const { Pool, types } = require('pg');
const { log } = require('../shared/observability');
// Public revisions are JSON numbers; reject values that cannot be represented exactly.
types.setTypeParser(20, v => { const n = Number(v); if (!Number.isSafeInteger(n)) throw new Error('Unsafe bigint'); return n; });
function createPool(config) {
  // pg gives connectionString precedence over sibling user/password options,
  // including absent credentials in the URL. Merge overrides into the URL first.
  const url = new URL(config.databaseUrl);
  if (config.databaseUser) url.username = config.databaseUser;
  if (config.databasePassword) url.password = config.databasePassword;
  const pool = new Pool({ connectionString: url.toString(),
    max: 10, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000 });
  pool.on('error', () => log({ event: 'database_connection_error' }));
  return pool;
}
async function transaction(pool, work, readOnly = false) {
  const client = await pool.connect();
  try {
    await client.query(readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
module.exports = { createPool, transaction };
