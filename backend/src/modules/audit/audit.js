const { randomUUID } = require('node:crypto');
const { traceId } = require('../../shared/observability');
const { checks: C, ok } = require('../../shared/api');
const { pageParams } = require('../../shared/query-params');

async function audit(db, actor, action, resourceType, resourceId = null) {
  await db.query(`INSERT INTO admin_audit_log(id,actor_id,actor_name,action,resource_type,resource_id,trace_id)
    VALUES($1,$2,$3,$4,$5,$6,$7)`, [randomUUID(), actor?.id || null, actor?.username || 'CLI', action, resourceType, resourceId, traceId()]);
}
function registerAuditRoutes(admin, { read }) {
  admin.get('/audit-logs', async (req, res) => {
    const { page, size } = pageParams(req.query);
    const type = req.query.resource_type == null ? null : C.value(req.query, 'resource_type', ['articles', 'categories', 'sources', 'media', 'admin_users']);
    const id = req.query.resource_id == null ? null : C.uuid(req.query, 'resource_id');
    const data = await read(async db => {
      const where = 'WHERE ($1::text IS NULL OR resource_type=$1) AND ($2::uuid IS NULL OR resource_id=$2)';
      const items = (await db.query(`SELECT * FROM admin_audit_log ${where} ORDER BY created_at DESC,id DESC LIMIT $3 OFFSET $4`, [type, id, size, (page - 1) * size])).rows;
      const total = (await db.query(`SELECT count(*) FROM admin_audit_log ${where}`, [type, id])).rows[0].count;
      return { items, total, page, page_size: size };
    });
    res.json(ok(data));
  });
}
module.exports = { audit, registerAuditRoutes };
