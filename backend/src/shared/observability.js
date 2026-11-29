const { AsyncLocalStorage } = require('node:async_hooks');
const { randomUUID } = require('node:crypto');
const context = new AsyncLocalStorage();
const traceId = () => context.getStore()?.traceId || randomUUID();
const log = record => process.stdout.write(JSON.stringify({ time: new Date().toISOString(), ...record }) + '\n');

function observe(logger = log) {
  return (req, res, next) => {
    const id = randomUUID(), started = performance.now();
    res.set('X-Trace-Id', id);
    context.run({ traceId: id }, () => {
      res.once('finish', () => {
        // Never log query strings, IPs, cookies, headers, bodies or arbitrary URLs.
        // Express route templates contain no article titles or chat messages.
        logger({ event: 'http_request', trace_id: id, method: req.method,
          route: typeof req.route?.path === 'string' ? req.baseUrl + req.route.path : 'unmatched',
          status: res.statusCode, duration_ms: Math.round(performance.now() - started),
          ...(res.locals.errorCode ? { error_code: res.locals.errorCode } : {}) });
      });
      next();
    });
  };
}
module.exports = { traceId, observe, log };
