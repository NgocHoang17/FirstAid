const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const sharp = require('sharp');
const { fixture } = require('../helpers/integration');
const { createApp } = require('../../src/app');
const { changePassword } = require('../../src/modules/auth/password');

test('health works without database sessions; readiness and diagnostics do not expose secrets', async t => {
  const calls = [], app = createApp({ query: async () => { throw new Error('private-password'); } }, { trustProxy: 0, sessionSecret: 'x'.repeat(40), aiBaseUrl: '', adminOrigin: 'http://localhost:3000' }, { logger: e => calls.push(e) });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => { app.locals.sessionStore.close(); await new Promise(resolve => server.close(resolve)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const live = await fetch(base + '/health/live?password=secret');
  assert.equal(live.status, 200);
  assert.equal((await live.json()).meta.trace_id, live.headers.get('x-trace-id'));
  const ready = await fetch(base + '/health/ready');
  assert.equal(ready.status, 503);
  assert.equal(JSON.stringify(await ready.json()).includes('private-password'), false);
  assert.equal(JSON.stringify(calls).includes('secret'), false);
  const spec = await fetch(base + '/api/v1/openapi.json');
  assert.equal(spec.status, 200);
  const document = await spec.json();
  assert.equal(document.openapi, '3.1.0');
  assert.equal(document.paths['/api/v1/admin/auth/password'].post.responses['204'].description, 'No content');
});

test('category bounds, media reuse/deletion and transactional audit are enforced', async t => {
  const logs = [], f = await fixture(t, { logger: e => logs.push(e) });
  const req = f.request;
  await f.login();
  const category = (await req('/admin/categories', { admin: true })).data.items[0];
  const search = await req('/admin/categories?q=' + encodeURIComponent(category.code.toLowerCase()), { admin: true });
  assert.equal(search.status, 200); assert.equal(search.data.total, 1); assert.equal(search.data.items[0].id, category.id);
  assert.equal((await req('/admin/sources?q=not-a-real-source', { admin: true })).data.total, 0);
  const source = f.library.sources[0];
  const noAccent = source.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  assert.equal((await req('/admin/sources?q=' + encodeURIComponent(noAccent), { admin: true })).data.items.some(item => item.id === source.id), true);
  for (const code of ['FA00', 'FA19', 'FA99']) {
    const response = await req('/admin/categories', { method: 'POST', admin: true, body: { ...category, code } });
    assert.equal(response.status, 400);
    assert.equal(response.json.meta.trace_id, response.headers.get('x-trace-id'));
  }
  await assert.rejects(f.pool.query("UPDATE categories SET code='FA99' WHERE id=$1", [category.id]), { code: '23514' });
  assert.equal((await req('/admin/system/status', { admin: true })).data.ai.status, 'not_configured');
  const data = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#abc' } }).png().toBuffer();
  const form = new FormData(); form.append('file', new Blob([data], { type: 'image/png' }), 'test.png');
  const uploaded = await req('/admin/media', { method: 'POST', body: form, admin: true });
  assert.equal(uploaded.status, 201);
  const id = uploaded.data.id;
  const unused = await req('/admin/media?usage=unused', { admin: true });
  assert.equal(unused.data.items.some(m => m.id === id && !m.in_use && m.size_bytes > 0), true);
  const article = structuredClone((await req('/articles/' + f.snapshot.articles[0].id)).data);
  delete article.id; delete article.content_revision;
  article.variant_key = 'test-' + randomUUID(); article.slug = 'test-' + randomUUID();
  article.steps.forEach(s => delete s.id);
  article.steps[0].images = [{ media_id: id, alt_text: 'Test' }];
  const created = await req('/admin/articles', { method: 'POST', body: article, admin: true });
  assert.equal(created.status, 201, JSON.stringify(created.error));
  assert.equal((await req('/admin/media/' + id, { method: 'DELETE', admin: true })).status, 409);
  assert.equal((await req('/admin/media?usage=used', { admin: true })).data.items.some(m => m.id === id && m.in_use), true);
  const before = (await req('/admin/audit-logs?resource_id=' + created.data.id, { admin: true })).data;
  assert.equal(before.total, 1); assert.equal(before.items[0].action, 'create');
  assert.equal(before.items[0].trace_id, created.json.meta.trace_id);
  const failed = await req('/admin/articles/' + created.data.id, { method: 'PUT', body: { ...created.data, expected_revision: 999 }, admin: true });
  assert.equal(failed.status, 409);
  assert.equal((await req('/admin/audit-logs?resource_id=' + created.data.id, { admin: true })).data.total, 1);
  assert.equal((await req('/admin/articles/' + created.data.id, { method: 'DELETE', admin: true })).status, 204);
  assert.equal((await req('/admin/media/' + id, { method: 'DELETE', admin: true })).status, 204);
  assert.equal((await req('/admin/media/' + id, { method: 'DELETE', admin: true })).status, 404);
  const audit = (await req('/admin/audit-logs?resource_type=media&page_size=1', { admin: true })).data;
  assert.equal(audit.total, 2); assert.equal(audit.items.length, 1);
  assert.equal(audit.items[0].action, 'delete');
  assert.equal(JSON.stringify(logs).includes(f.config.seedPassword), false);
});

test('password changes and CLI reset revoke all sessions, including access to private media', async t => {
  const f = await fixture(t); await f.login();
  const me = (await f.request('/admin/auth/me', { admin: true })).data;
  await f.refresh();
  // Capture a second independent session, as on another device.
  const start = await fetch(f.base + '/admin/auth/csrf');
  const token = (await start.json()).data.token;
  const login = await fetch(f.base + '/admin/auth/login', { method: 'POST', headers: { Cookie: start.headers.getSetCookie()[0].split(';')[0], 'X-CSRF-TOKEN': token, 'Content-Type': 'application/json' }, body: JSON.stringify({ username: f.config.seedUsername, password: f.config.seedPassword }) });
  assert.equal(login.status, 200);
  const secondCookie = login.headers.getSetCookie()[0].split(';')[0];
  const form = new FormData();
  form.append('file', new Blob([await sharp({ create: { width: 8, height: 8, channels: 3, background: '#abc' } }).png().toBuffer()], { type: 'image/png' }), 'private.png');
  const uploaded = await f.request('/admin/media', { method: 'POST', body: form, admin: true });
  assert.equal(uploaded.status, 201);
  const privateUrl = f.base.replace('/api/v1', '') + uploaded.data.url;
  assert.equal((await fetch(privateUrl, { headers: { Cookie: secondCookie } })).status, 200);
  const attempt = body => f.request('/admin/auth/password', { method: 'POST', admin: true, body });
  assert.equal((await attempt({ current_password: 'wrong', new_password: 'a-new-long-password' })).status, 401);
  assert.equal((await attempt({ current_password: f.config.seedPassword, new_password: 'short' })).status, 400);
  assert.equal((await attempt({ current_password: f.config.seedPassword, new_password: 'a-new-long-password' })).status, 204);
  assert.equal((await f.request('/admin/auth/me', { admin: true })).status, 401);
  assert.equal((await fetch(f.base + '/admin/auth/me', { headers: { Cookie: secondCookie } })).status, 401);
  assert.equal((await fetch(privateUrl, { headers: { Cookie: secondCookie } })).status, 404);
  await f.refresh();
  const login2 = await f.request('/admin/auth/login', { method: 'POST', admin: true, body: { username: f.config.seedUsername, password: 'a-new-long-password' } });
  assert.equal(login2.status, 200);
  await changePassword(f.pool, { username: f.config.seedUsername, newPassword: 'reset-long-password', reset: true });
  assert.equal((await f.request('/admin/auth/me', { admin: true })).status, 401);
  const audit = (await f.pool.query("SELECT action FROM admin_audit_log WHERE resource_id=$1 ORDER BY created_at", [me.id])).rows;
  assert.equal(audit.some(e => e.action === 'password_change'), true);
  assert.equal(audit.some(e => e.action === 'password_reset'), true);
  assert.equal(JSON.stringify(audit).includes('password-only'), false);
});

test('media deletion waits for attachments and an attachment cannot commit after deletion', { timeout: 15000 }, async t => {
  const f = await fixture(t); await f.login();
  const template = structuredClone((await f.request('/articles/' + f.snapshot.articles[0].id)).data);
  const body = imageId => {
    const b = structuredClone(template);
    delete b.id; delete b.content_revision;
    b.variant_key = 'race-' + randomUUID(); b.slug = b.variant_key;
    b.steps.forEach(s => delete s.id);
    if (imageId) b.steps[0].images = [{ media_id: imageId, alt_text: 'Race' }];
    return b;
  };
  const bytes = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#abc' } }).png().toBuffer();
  const upload = async () => {
    const form = new FormData(); form.append('file', new Blob([bytes], { type: 'image/png' }), 'race.png');
    const r = await f.request('/admin/media', { method: 'POST', body: form, admin: true });
    assert.equal(r.status, 201); return r.data.id;
  };
  const client = await f.pool.connect();
  try {
    const blocked = async () => {
      for (let n = 0; n < 100; n++) {
        const r = await f.pool.query('SELECT 1 FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))', [client.processID]);
        if (r.rowCount) return;
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      throw new Error('Expected concurrent request to wait for media lock');
    };
    const first = await upload();
    const draft = await f.request('/admin/articles', { method: 'POST', admin: true, body: body() });
    assert.equal(draft.status, 201);
    await client.query('BEGIN');
    await client.query('SELECT id FROM media_assets WHERE id=$1 FOR KEY SHARE', [first]);
    const deleting = f.request('/admin/media/' + first, { method: 'DELETE', admin: true });
    await blocked();
    const stepId = randomUUID();
    await client.query('INSERT INTO article_steps(id,article_id,position,title,instruction,images_json) VALUES($1,$2,$3,$4,$5,$6)', [stepId, draft.data.id, draft.data.steps.length + 1, 'Concurrent step', 'Test instruction', JSON.stringify([{ media_id: first, alt_text: 'Race' }])]);
    await client.query('COMMIT');
    assert.equal((await deleting).status, 409);
    const second = await upload(), attachingBody = body(second);
    await client.query('BEGIN');
    await client.query('SELECT id FROM media_assets WHERE id=$1 FOR UPDATE', [second]);
    const attaching = f.request('/admin/articles', { method: 'POST', admin: true, body: attachingBody });
    await blocked();
    await client.query('DELETE FROM media_assets WHERE id=$1', [second]);
    await client.query('COMMIT');
    assert.equal((await attaching).status, 400);
    assert.equal((await f.pool.query('SELECT 1 FROM articles WHERE slug=$1', [attachingBody.slug])).rowCount, 0);
  } finally { await client.query('ROLLBACK'); client.release(); }
});
