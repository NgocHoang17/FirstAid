const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { aiReady } = require('../../src/modules/operations/operations.routes');

test('AI diagnostics report actual mode and bounded safe metadata only', async t => {
  let body = { status: 'ready', mode: 'extractive', generation_configured: 'grounded', document_count: 24, snapshot_sync: { status: 'ready', secret: 'private' }, token: 'private', model: 'private' };
  const server = createServer((req, res) => { assert.equal(req.headers['x-internal-token'], 'test-token'); res.end(typeof body === 'string' ? body : JSON.stringify(body)); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const config = { aiBaseUrl: 'http://127.0.0.1:' + server.address().port, aiToken: 'test-token' };
  assert.deepEqual(await aiReady(config), { status: 'ready', mode: 'extractive', generation_configured: 'grounded', document_count: 24, snapshot_sync: { status: 'ready' } });
  body = { status: 'ready', mode: 'private', generation_configured: 'private', document_count: -1, snapshot_sync: { status: 'private' } };
  assert.deepEqual(await aiReady(config), { status: 'ready' });
  body = 'x'.repeat(16385);
  assert.deepEqual(await aiReady(config), { status: 'unavailable' });
  assert.deepEqual(await aiReady({}), { status: 'not_configured' });
});
