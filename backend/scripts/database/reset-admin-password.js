const { loadConfig, loadEnv } = require('../../src/config');
const { createPool } = require('../../src/database/pool');
const { changePassword } = require('../../src/modules/auth/password');

async function main() {
  loadEnv();
  const username = process.argv[2], newPassword = process.env.FIRSTAID_NEW_ADMIN_PASSWORD;
  delete process.env.FIRSTAID_NEW_ADMIN_PASSWORD;
  if (!username || process.argv.length !== 3) throw new Error('Usage: npm run admin:reset-password -- <username>; provide FIRSTAID_NEW_ADMIN_PASSWORD in the environment');
  const pool = createPool(loadConfig());
  try { await changePassword(pool, { username, newPassword, reset: true }); }
  finally { await pool.end(); }
  process.stdout.write('Admin password reset; all existing sessions revoked.\n');
}
main().catch(err => { process.stderr.write((err.code || err.message) + '\n'); process.exitCode = 1; });
