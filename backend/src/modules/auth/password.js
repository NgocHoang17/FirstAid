const bcrypt = require('bcryptjs');
const { invalid, notFound, ApiFailure } = require('../../shared/api');
const { transaction } = require('../../database/pool');
const { audit } = require('../audit/audit');

function passwordValue(value) {
  if (typeof value !== 'string' || value.length < 12 || Buffer.byteLength(value, 'utf8') > 72) throw invalid('new_password', 'Mật khẩu cần ít nhất 12 ký tự và tối đa 72 byte UTF-8');
  return value;
}
async function changePassword(pool, { id, username, currentPassword, newPassword, actor, reset = false }) {
  passwordValue(newPassword);
  return transaction(pool, async db => {
    const user = (await db.query(`SELECT id,username,password_hash FROM admin_users WHERE ${id ? 'id' : 'username'}=$1 AND enabled=true FOR UPDATE`, [id || username])).rows[0];
    if (!user) throw notFound();
    if (!reset && (typeof currentPassword !== 'string' || currentPassword.length > 200 || !await bcrypt.compare(currentPassword, user.password_hash))) throw new ApiFailure(401, 'INVALID_CREDENTIALS', 'Mật khẩu hiện tại không đúng');
    if (await bcrypt.compare(newPassword, user.password_hash)) throw invalid('new_password', 'Mật khẩu mới phải khác mật khẩu hiện tại');
    await db.query('UPDATE admin_users SET password_hash=$2,session_version=session_version+1 WHERE id=$1', [user.id, await bcrypt.hash(newPassword, 12)]);
    await db.query("DELETE FROM admin_sessions WHERE sess->>'adminId'=$1", [user.id]);
    await audit(db, actor, reset ? 'password_reset' : 'password_change', 'admin_users', user.id);
  });
}
module.exports = { changePassword, passwordValue };
