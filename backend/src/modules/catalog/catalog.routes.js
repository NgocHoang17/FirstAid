const { Catalog } = require('./catalog.service');
const { checks: C, ok } = require('../../shared/api');
const { pageParams, bounded } = require('../../shared/query-params');
const { audit } = require('../audit/audit');
const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

function registerCatalogRoutes(api, admin, { read, write }) {
  for (const [resource, single, save, remove] of [
    ['categories', 'category', 'saveCategory', 'deleteCategory'], ['sources', 'source', 'saveSource', 'deleteSource'],
  ]) {
    admin.get('/' + resource, async (req, res) => {
      const { page, size } = pageParams(req.query);
      const query = normalize(C.text(req.query, 'q', 2000) || '');
      const all = (await read(db => new Catalog(db)[resource](true))).filter(row => !query || normalize(`${row.name || row.title} ${row.code}`).includes(query));
      res.json(ok({ items: all.slice((page - 1) * size, page * size), page, page_size: size, total: all.length }));
    });
    admin.get('/' + resource + '/:id', async (req, res) => res.json(ok(await read(db => new Catalog(db)[single](C.uuid(req.params, 'id'))))));
    for (const method of ['post', 'put']) admin[method]('/' + resource + (method === 'put' ? '/:id' : ''), async (req, res) => {
      const data = await write(async db => {
        const result = await new Catalog(db)[save](method === 'put' ? C.uuid(req.params, 'id') : null, req.body);
        await audit(db, req.admin, method === 'put' ? 'update' : 'create', resource, result.id);
        return result;
      });
      res.status(method === 'post' ? 201 : 200).json(ok(data));
    });
    admin.delete('/' + resource + '/:id', async (req, res) => {
      const id = C.uuid(req.params, 'id');
      await write(async db => { await new Catalog(db)[remove](id); await audit(db, req.admin, 'delete', resource, id); });
      res.status(204).end();
    });
  }
  api.get('/categories', async (req, res) => res.json(ok(bounded(await read(db => new Catalog(db).categories(false)), 30))));
  api.get('/sources', async (req, res) => res.json(ok(bounded(await read(db => new Catalog(db).sources(false)), 100))));
  api.get('/sources/:id', async (req, res) => res.json(ok(await read(db => new Catalog(db).source(C.uuid(req.params, 'id'), false)))));
}

module.exports = { registerCatalogRoutes };
