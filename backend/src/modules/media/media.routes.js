const { randomUUID } = require('node:crypto');
const { normalizeImage, uploadMiddleware } = require('./media.service');
const { checks: C, invalid, notFound, inUse, ok } = require('../../shared/api');
const { publicFilter } = require('../../database/row-mappers');
const { pageParams } = require('../../shared/query-params');
const { audit } = require('../audit/audit');
const referenced = `EXISTS (SELECT 1 FROM article_steps st WHERE st.images_json @> jsonb_build_array(jsonb_build_object('media_id',m.id::text)))`;

function registerMediaRoutes(api, admin, { read, write }) {
  admin.get('/media', async (req, res) => {
    const { page, size } = pageParams(req.query);
    const usage = req.query.usage == null ? 'all' : C.value(req.query, 'usage', ['all', 'used', 'unused']);
    const result = await read(async db => {
      const where = usage === 'all' ? '' : `WHERE ${usage === 'unused' ? 'NOT ' : ''}${referenced}`;
      const items = (await db.query(`SELECT m.id,m.mime_type,m.width,m.height,octet_length(m.content) AS size_bytes,m.created_at,
        ${referenced} AS in_use FROM media_assets m ${where} ORDER BY m.created_at DESC,m.id DESC LIMIT $1 OFFSET $2`, [size, (page - 1) * size])).rows;
      return { items: items.map(m => ({ ...m, url: '/api/v1/media/' + m.id })), page, page_size: size,
        total: (await db.query(`SELECT count(*) FROM media_assets m ${where}`)).rows[0].count };
    });
    res.json(ok(result));
  });
  admin.delete('/media/:id', async (req, res) => {
    const id = C.uuid(req.params, 'id');
    await write(async db => {
      if (!(await db.query('SELECT id FROM media_assets WHERE id=$1 FOR UPDATE', [id])).rowCount) throw notFound();
      if ((await db.query(`SELECT 1 FROM media_assets m WHERE m.id=$1 AND ${referenced}`, [id])).rowCount) throw inUse();
      await db.query('DELETE FROM media_assets WHERE id=$1', [id]);
      await audit(db, req.admin, 'delete', 'media', id);
    });
    res.status(204).end();
  });
  admin.post('/media', uploadMiddleware('admin'), async (req, res) => {
    if (!req.file) throw invalid('file', 'Cần một ảnh');
    const image = await normalizeImage(req.file.buffer), id = randomUUID();
    await write(async db => {
      await db.query('INSERT INTO media_assets(id,mime_type,width,height,content) VALUES($1,$2,$3,$4,$5)', [id, image.mime, image.width, image.height, image.bytes]);
      await audit(db, req.admin, 'upload', 'media', id);
    });
    res.status(201).json(ok({ id, url: '/api/v1/media/' + id, width: image.width, height: image.height }));
  });
  api.get('/media/:id', async (req, res) => {
    const id = C.uuid(req.params, 'id');
    const image = await read(async db => {
      const isAdmin = req.session.adminId && (await db.query('SELECT 1 FROM admin_users WHERE id=$1 AND enabled=true AND session_version=$2', [req.session.adminId, req.session.adminVersion || 0])).rowCount;
      const result = await db.query(`SELECT m.mime_type,m.content FROM media_assets m WHERE m.id=$1 ${isAdmin ? '' : `AND EXISTS (
        SELECT 1 FROM article_steps st JOIN articles a ON a.id=st.article_id JOIN categories c ON c.id=a.category_id
        WHERE ${publicFilter} AND st.images_json @> $2::jsonb)`}`, isAdmin ? [id] : [id, JSON.stringify([{ media_id: id }])]);
      if (!result.rows[0]) throw notFound();
      return result.rows[0];
    });
    res.set('Cache-Control', 'private, no-store').type(image.mime_type).send(image.content);
  });
}

module.exports = { registerMediaRoutes };
