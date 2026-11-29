const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { once } = require('node:events');
const { createServer } = require('node:net');
const { mkdtemp, writeFile, readFile, rm } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');
const { fixture } = require('../helpers/integration');
const run = promisify(execFile);
const root = path.resolve(__dirname, '../../..');

async function until(work, description, timeout = 15000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await work()) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Timed out waiting for ' + description);
}

test('Node + real FastAPI: grounded retrieval, multipart, ETag and publish/unpublish refresh', { timeout: 60000 }, async t => {
  const python = process.env.FIRSTAID_PYTHON;
  assert.ok(python, 'Set FIRSTAID_PYTHON to a Python environment with ai/requirements-lock.txt and tools/runtime-requirements.txt installed');
  const f = await fixture(t);
  const scratch = await mkdtemp(path.join(os.tmpdir(), 'firstaid-stack-'));
  t.after(async () => {
    if (path.dirname(scratch) !== path.resolve(os.tmpdir()) || !path.basename(scratch).startsWith('firstaid-stack-')) throw new Error('Invalid test cleanup path');
    await rm(scratch, { recursive: true });
  });
  const snapshot = path.join(scratch, 'snapshot.json'), index = path.join(scratch, 'corpus.json');
  await writeFile(snapshot, JSON.stringify((await f.request('/offline-snapshot?schema_version=2')).json));
  const env = { ...process.env, PYTHONPATH: path.join(root, 'ai'), AI_INTERNAL_TOKEN: f.config.aiToken,
    AI_INDEX_PATH: index, AI_PUBLIC_SNAPSHOT_URL: f.base + '/offline-snapshot?schema_version=2', AI_SNAPSHOT_POLL_SECONDS: '1', AI_GENERATION_MODE: 'extractive', GEMINI_API_KEY: '' };
  await run(python, ['-m', 'firstaid_rag', snapshot, index], { cwd: root, env, windowsHide: true, timeout: 20000 });
  const portProbe = createServer(); await new Promise(resolve => portProbe.listen(0, '127.0.0.1', resolve));
  const port = portProbe.address().port; await new Promise(resolve => portProbe.close(resolve));
  const aiUrl = 'http://127.0.0.1:' + port;
  f.config.aiBaseUrl = aiUrl;
  const processAI = spawn(python, ['-m', 'uvicorn', 'firstaid_rag.app:create_app', '--factory', '--host', '127.0.0.1', '--port', String(port), '--no-access-log'], { cwd: path.join(root, 'ai'), env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = ''; processAI.stdout.on('data', b => { output = (output + b).slice(-4000); }); processAI.stderr.on('data', b => { output = (output + b).slice(-4000); });
  const closed = once(processAI, 'close');
  t.after(async () => { processAI.kill(); await closed; });
  const health = async () => {
    if (processAI.exitCode !== null) throw new Error('FastAPI exited: ' + output);
    try { return await (await fetch(aiUrl + '/health', { headers: { 'X-Internal-Token': f.config.aiToken }, signal: AbortSignal.timeout(1000) })).json(); } catch { return {}; }
  };
  await until(async () => (await health()).status === 'ready', 'FastAPI startup');
  assert.equal((await fetch(aiUrl + '/health')).status, 401);
  await f.login();
  assert.equal((await f.request('/admin/system/status', { admin: true })).data.ai.status, 'ready');
  const ask = () => f.request('/assistant/query', { method: 'POST', body: { client_request_id: randomUUID(), message: 'Kiến thức CPR người lớn', age_group: 'ADULT', context_mode: 'learning' } });
  const reply = await ask();
  assert.equal(reply.data.status, 'answered', JSON.stringify(reply));
  assert.ok(reply.data.citations.length > 0);
  const citation = reply.data.citations[0];
  const article = (await f.request('/admin/articles/' + citation.article_id, { admin: true })).data;
  const oldVersion = (await health()).corpus_version;
  const before = await f.request('/offline-snapshot?schema_version=2');
  assert.equal((await f.request('/offline-snapshot?schema_version=2', { headers: { 'If-None-Match': before.headers.get('etag') } })).status, 304);
  assert.equal((await f.request('/admin/articles/' + article.id + '/unpublish', { method: 'POST', admin: true, body: { expected_revision: article.content_revision } })).status, 200);
  // Even before refresh, the gateway rejects evidence withdrawn from PostgreSQL.
  assert.notEqual((await ask()).data.status, 'answered');
  await until(async () => {
    const artifact = JSON.parse(await readFile(index, 'utf8'));
    return !artifact.documents.some(d => d.article_id === article.id) && (await health()).corpus_version !== oldVersion;
  }, 'unpublish refresh');
  const withdrawn = (await health()).corpus_version;
  assert.notEqual((await f.request('/offline-snapshot?schema_version=2')).headers.get('etag'), before.headers.get('etag'));
  assert.equal((await f.request('/admin/articles/' + article.id + '/publish', { method: 'POST', admin: true, body: { expected_revision: article.content_revision } })).status, 200);
  await until(async () => (await health()).corpus_version !== withdrawn, 'publish refresh');
  assert.equal((await ask()).data.status, 'answered');
  const form = new FormData();
  form.append('request', new Blob([JSON.stringify({ client_request_id: randomUUID(), message: 'Kiến thức sơ cứu', context_mode: 'learning', age_group: null })], { type: 'application/json' }), 'request.json');
  form.append('image', new Blob([await sharp({ create: { width: 64, height: 64, channels: 3, background: '#fff' } }).png().toBuffer()], { type: 'image/png' }), 'blank.png');
  const image = await f.request('/assistant/query-with-image', { method: 'POST', body: form });
  assert.equal(image.status, 200); assert.equal(image.data.status, 'clarification_needed');
  // Existing live media lifecycle suite also runs against this disposable server.
  const media = await run(python, ['-m', 'pytest', 'tools/tests/test_step_media_live.py', '-q'], { cwd: root, env: { ...env, FIRSTAID_MEDIA_TEST_URL: f.base, FIRSTAID_MEDIA_TEST_USER: f.config.seedUsername, FIRSTAID_MEDIA_TEST_PASSWORD: f.config.seedPassword,
    // Optional export lets the existing Flutter publication-sync test read real snapshots.
    ...(process.env.FIRSTAID_TEST_SNAPSHOTS ? { FIRSTAID_TEST_SNAPSHOTS: process.env.FIRSTAID_TEST_SNAPSHOTS } : {}) }, windowsHide: true, timeout: 20000 });
  assert.match(media.stdout, /1 passed/);
});
