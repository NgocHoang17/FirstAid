const { ok } = require('../../shared/api');

async function databaseReady(pool) {
  try {
    // The query timeout bounds DB response time; pool connection timeout is 5s.
    const result = await pool.query({ text: 'SELECT 1 FROM public_data_state WHERE id=1', query_timeout: 2000 });
    return result.rowCount === 1;
  } catch { return false; }
}
async function aiReady(config) {
  if (!config.aiBaseUrl || !config.aiToken) return { status: 'not_configured' };
  try {
    const response = await fetch(config.aiBaseUrl + '/health', { headers: { 'X-Internal-Token': config.aiToken }, signal: AbortSignal.timeout(2000), redirect: 'error' });
    if (!response.ok) { await response.body?.cancel(); return { status: 'unavailable' }; }
    let size = 0; const chunks = [];
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 16384) throw new Error('Invalid health response');
      chunks.push(chunk);
    }
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (body.status !== 'ready') return { status: 'unavailable' };
    const result = { status: 'ready' };
    // Only expose known diagnostics; never forward tokens, URLs or arbitrary provider fields.
    if (['extractive', 'grounded'].includes(body.mode)) result.mode = body.mode;
    if (['extractive', 'grounded'].includes(body.generation_configured)) result.generation_configured = body.generation_configured;
    if (Number.isSafeInteger(body.document_count) && body.document_count >= 0) result.document_count = body.document_count;
    if (['pending', 'disabled', 'ready', 'unavailable'].includes(body.snapshot_sync?.status)) result.snapshot_sync = { status: body.snapshot_sync.status };
    return result;
  } catch { return { status: 'unavailable' }; }
}
function registerOperations(app, admin, { pool, config }) {
  app.get('/api/v1/openapi.json', (req, res) => res.json(require('./openapi')));
  // Liveness intentionally does not depend on sessions, PostgreSQL or AI.
  app.get('/health/live', (req, res) => res.json(ok({ status: 'alive' })));
  app.get('/health/ready', async (req, res) => {
    const ready = await databaseReady(pool);
    res.status(ready ? 200 : 503).json(ok({ status: ready ? 'ready' : 'unavailable', database: ready ? 'ready' : 'unavailable' }));
  });
  admin.get('/system/status', async (req, res) => {
    const [database, ai] = await Promise.all([databaseReady(pool), aiReady(config)]);
    res.json(ok({ database: { status: database ? 'ready' : 'unavailable' }, ai }));
  });
}
module.exports = { registerOperations, aiReady };
