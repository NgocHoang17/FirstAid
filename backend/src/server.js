const { loadConfig, loadEnv } = require('./config');
const { createPool } = require('./database/pool');
const { migrate } = require('./database/migrate');
const { bootstrap } = require('./database/bootstrap');
const { createApp } = require('./app');
const { log } = require('./shared/observability');
async function main() {
  loadEnv();
  const config = loadConfig(), pool = createPool(config);
  try {
    await migrate(pool); await bootstrap(pool, config);
    const app = createApp(pool, config);
    const server = app.listen(config.port, config.host, () => log({ event: 'listening', host: config.host, port: config.port }));
    server.requestTimeout = 45000; server.headersTimeout = 10000;
    let closing = false;
    const shutdown = () => {
      if (closing) return; closing = true;
      const timer = setTimeout(() => process.exit(1), 10000).unref();
      server.close(async () => { app.locals.sessionStore.close(); await pool.end(); clearTimeout(timer); });
      server.closeIdleConnections();
    };
    process.once('SIGINT', shutdown); process.once('SIGTERM', shutdown);
    server.on('error', async () => { log({ event: 'server_error' }); app.locals.sessionStore.close(); await pool.end(); process.exitCode = 1; });
  } catch (err) { await pool.end(); throw err; }
}
if (require.main === module) main().catch(err => { log({ event: 'startup_failed', error_type: /^[A-Z0-9_]{1,40}$/.test(err.code || '') ? err.code : err.name }); process.exitCode = 1; });
module.exports = { main };
