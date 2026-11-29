const { Articles } = require('./article.service');
const { checks: C, ok } = require('../../shared/api');
const { pageParams, filters } = require('../../shared/query-params');
const { audit } = require('../audit/audit');

function registerArticleRoutes(api, admin, { config, read, write }) {
  admin.get('/articles', async (req, res) => {
    const { page, size } = pageParams(req.query), filter = filters(req.query);
    const data = await read(async db => {
      const service = new Articles(db, config);
      return { items: await service.list(filter, true, page, size), page, page_size: size, total: await service.count(filter) };
    });
    res.json(ok(data));
  });
  admin.get('/articles/:id', async (req, res) => res.json(ok(await read(db => new Articles(db, config).get(C.uuid(req.params, 'id'), true)))));
  for (const method of ['post', 'put']) admin[method]('/articles' + (method === 'put' ? '/:id' : ''), async (req, res) => {
    const result = await write(async db => {
      const data = await new Articles(db, config).save(method === 'put' ? C.uuid(req.params, 'id') : null, req.body);
      await audit(db, req.admin, method === 'put' ? 'update' : 'create', 'articles', data.id);
      return data;
    });
    res.status(method === 'post' ? 201 : 200).json(ok(result));
  });
  admin.delete('/articles/:id', async (req, res) => {
    const id = C.uuid(req.params, 'id');
    await write(async db => { await new Articles(db, config).delete(id); await audit(db, req.admin, 'delete', 'articles', id); });
    res.status(204).end();
  });
  for (const action of ['publish', 'unpublish']) admin.post(`/articles/:id/${action}`, async (req, res) => {
    const id = C.uuid(req.params, 'id');
    const result = await write(async db => {
      const data = await new Articles(db, config)[action](id, C.revision(req.body));
      await audit(db, req.admin, action, 'articles', id);
      return data;
    });
    res.json(ok(result));
  });

  api.get('/articles', async (req, res) => res.json(ok({ items: await read(db => new Articles(db, config).list(filters(req.query))) })));
  api.get('/articles/:id', async (req, res) => res.json(ok(await read(db => new Articles(db, config).get(C.uuid(req.params, 'id'))))));
}

module.exports = { registerArticleRoutes };
