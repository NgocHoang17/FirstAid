// Keep request/response shapes alongside the HTTP operations; no runtime secrets.
const ref = name => ({ $ref: '#/components/schemas/' + name });
const str = (maxLength, extra = {}) => ({ type: 'string', ...(maxLength ? { maxLength } : {}), ...extra });
const uuid = str(36, { format: 'uuid' }), date = str(null, { format: 'date-time' });
const int = (minimum = 0, maximum = Number.MAX_SAFE_INTEGER) => ({ type: 'integer', minimum, maximum });
const bool = { type: 'boolean' };
const nullable = schema => ({ anyOf: [schema, { type: 'null' }] });
const enumeration = values => ({ type: 'string', enum: values });
const arr = (items, maxItems) => ({ type: 'array', items, ...(maxItems ? { maxItems } : {}) });
const obj = (properties, required = []) => ({ type: 'object', properties, ...(required.length ? { required } : {}) });
const strings = arr(str(4000), 100), age = enumeration(['ADULT', 'CHILD', 'ALL']);
const categoryFields = { code: str(4, { pattern: '^FA(0[1-9]|1[0-8])$' }), name: str(200), group_code: enumeration(['CIRCULATION', 'TRAUMA', 'ENVIRONMENT', 'OTHER']), description: str(4000), keywords: strings, sort_order: int(0, 10000), is_active: bool };
const sourceFields = { code: str(80), title: str(300), publisher: str(500), publication_year: nullable(int(1000, 9999)), media_type: enumeration(['PDF', 'WEB']), page_count: nullable(int(1, 100000)), original_url: nullable(str(2000, { pattern: '^https://' })), rights_note: nullable(str(4000)), is_active: bool };
const articleFields = { category_id: uuid, slug: str(200), variant_key: str(100), title: str(200), age_group: age, applies_to: str(4000), summary: str(1000), recognition: strings, quick_actions: strings, warnings: strings, seek_help: strings, steps: arr(ref('Step'), 50), references: arr(ref('Reference'), 100) };
const articleRequired = ['category_id', 'slug', 'variant_key', 'title', 'age_group', 'recognition', 'quick_actions', 'warnings', 'seek_help', 'steps', 'references'];
const summaryFields = Object.fromEntries(['category_id', 'slug', 'variant_key', 'title', 'age_group', 'summary'].map(k => [k, articleFields[k]]));
const queryFields = { client_request_id: uuid, message: str(2000, { minLength: 1 }), age_group: nullable(age), context_mode: enumeration(['learning', 'unspecified']), context_messages: arr(str(2000), 4) };
const schemas = {
  Error: obj({ error: obj({ code: str(), message: str(), field_errors: arr(obj({ field: str(), message: str() })) }, ['code', 'message', 'field_errors']), meta: ref('Meta') }, ['error', 'meta']),
  Meta: obj({ trace_id: uuid }, ['trace_id']),
  CategoryInput: obj(categoryFields, ['code', 'name', 'group_code', 'keywords']),
  Category: obj({ id: uuid, ...categoryFields }, ['id', ...Object.keys(categoryFields)]),
  SourceInput: { ...obj(sourceFields, ['code', 'title', 'publisher', 'media_type']), description: 'PDF requires page_count. WEB requires HTTPS original_url and null page_count. Revision is assigned by the server.' },
  Source: obj({ id: uuid, ...sourceFields, revision: int(1) }),
  StepImage: obj({ media_id: uuid, url: str(), alt_text: { ...nullable(str(1000)), description: 'Optional on write. The server supplies a label if omitted or blank.' }, caption: str(1000) }, ['media_id']),
  Step: obj({ id: uuid, position: int(1, 50), title: str(200), instruction: str(4000), asset_key: nullable(str(200)), image_url: nullable(str(2000, { pattern: '^https://' })), alt_text: nullable(str(1000)), image_layout: enumeration(['stacked', 'grid', 'carousel']), images: arr(ref('StepImage'), 6) }, ['position', 'title', 'instruction']),
  Reference: obj({ source_id: uuid, page_start: nullable(int(1, 100000)), page_end: nullable(int(1, 100000)), section_key: str(80), note: nullable(str(4000)) }, ['source_id']),
  ArticleInput: obj({ ...articleFields, content_checked: bool }, articleRequired),
  ArticleUpdate: obj({ ...articleFields, content_checked: bool, expected_revision: int(1) }, [...articleRequired, 'expected_revision']),
  PublicArticle: obj({ id: uuid, ...articleFields, content_revision: int(1), updated_at: date }),
  AdminArticle: obj({ id: uuid, ...articleFields, content_revision: int(1), updated_at: date, status: enumeration(['DRAFT', 'PUBLISHED']), content_checked: bool, checked_at: nullable(date) }),
  ArticleSummary: obj({ id: uuid, ...summaryFields, content_revision: int(1), updated_at: date }),
  AdminArticleSummary: obj({ id: uuid, ...summaryFields, content_revision: int(1), updated_at: date, status: enumeration(['DRAFT', 'PUBLISHED']), content_checked: bool }),
  Admin: obj({ id: uuid, username: str(100), role: enumeration(['ADMIN']) }),
  MediaUpload: obj({ id: uuid, url: str(), width: int(1), height: int(1) }),
  Media: obj({ id: uuid, url: str(), width: int(1), height: int(1), mime_type: enumeration(['image/png', 'image/jpeg']), size_bytes: int(1), in_use: bool, created_at: date }),
  Audit: obj({ id: uuid, actor_id: nullable(uuid), actor_name: str(100), action: str(40), resource_type: str(30), resource_id: nullable(uuid), trace_id: uuid, created_at: date }),
  Query: obj(queryFields, ['client_request_id', 'message', 'context_mode']),
  ChatResponse: obj({ request_id: uuid, status: enumeration(['answered', 'clarification_needed', 'emergency_redirect', 'insufficient_evidence', 'out_of_scope', 'unavailable']),
    answer_blocks: arr(obj({ text: str(20000), citation_ids: arr(str()), kind: enumeration(['paragraph', 'heading', 'steps', 'warning', 'help']) }, ['text', 'citation_ids'])),
    citations: arr(obj({ id: str(), evidence_id: str(), source_id: uuid, source_revision: int(1), source_title: str(), page_start: nullable(int(1)), page_end: nullable(int(1)), article_id: nullable(uuid), article_revision: nullable(int(1)) })),
    suggested_category_code: nullable(str(4)), suggested_article_id: nullable(uuid), safety_message_code: nullable(enumeration(['CONTACT_HELP', 'OPEN_FIRST_AID_GUIDE'])), clarification_question: nullable(str()), corpus_version: nullable(str()), generation_mode: enumeration(['extractive', 'grounded']) }),
  Snapshot: { ...obj({ schema_version: { type: 'integer', enum: [1, 2] }, data_version: str(), generated_at: date, app_config: obj({ locale: str(), emergency_number: str() }), categories: arr(ref('Category'), 30), articles: arr(ref('PublicArticle'), 500), sources: arr(ref('Source'), 100), region_code: str(), facilities: { type: 'array', maxItems: 0 } }, ['schema_version', 'data_version', 'generated_at', 'app_config', 'categories', 'articles', 'sources']), description: 'V1 requires region_code and includes facilities: []. V2 omits both. The schema versions have distinct ETags.' },
};
const envelope = schema => obj({ data: schema, meta: ref('Meta') }, ['data', 'meta']);
const list = schema => obj({ items: arr(schema) }, ['items']);
const page = schema => obj({ items: arr(schema), page: int(1), page_size: int(1, 100), total: int() }, ['items', 'page', 'page_size', 'total']);
const param = (name, schema, location = 'query', required = false) => ({ name, in: location, required, schema });
const paging = [param('page', int(1, 100000)), param('page_size', int(1, 100))];
const filters = [param('category_id', uuid), param('age_group', age), param('q', str(2000))];
const paths = {};
function operation(route, method, summary, schema, options = {}) {
  const status = options.status || 200, admin = route.includes('/admin/');
  const json = shape => ({ 'application/json': { schema: shape } });
  const headers = { 'X-Trace-Id': { description: 'Same trace ID as meta.trace_id', schema: uuid } };
  const entry = { summary, operationId: method + route.replace(/[^a-zA-Z0-9]+/g, '_'), security: admin ? [{ adminSession: [] }] : [],
    responses: { [status]: { description: status === 204 ? 'No content' : 'Success', headers,
      ...(status === 204 ? {} : { content: json(envelope(schema)) }) }, default: { description: 'Validation, authentication, conflict, quota or service error', content: json(ref('Error')) } } };
  const parameters = [...(route.includes('{id}') ? [param('id', uuid, 'path', true)] : []), ...(options.parameters || [])];
  if (admin && method !== 'get') parameters.push(param('X-CSRF-TOKEN', str(), 'header', true));
  if (parameters.length) entry.parameters = parameters;
  if (options.body) entry.requestBody = { required: true, content: options.multipart ? { 'multipart/form-data': { schema: options.body, ...(options.encoding ? { encoding: options.encoding } : {}) } } : json(options.body) };
  if (options.description) entry.description = options.description;
  if (options.extraResponses) Object.assign(entry.responses, options.extraResponses);
  (paths[route] ||= {})[method] = entry;
  return entry;
}
for (const [resource, name] of [['categories', 'Category'], ['sources', 'Source'], ['articles', 'Article']]) {
  const base = '/api/v1/' + resource, privateBase = '/api/v1/admin/' + resource;
  operation(base, 'get', 'List public ' + resource, list(ref(name === 'Article' ? 'ArticleSummary' : name)), { parameters: name === 'Article' ? filters : [] });
  if (resource !== 'categories') operation(base + '/{id}', 'get', 'Read public ' + resource, ref(name === 'Article' ? 'PublicArticle' : name));
  operation(privateBase, 'get', 'List admin ' + resource, page(ref(name === 'Article' ? 'AdminArticleSummary' : name)), { parameters: [...paging, ...(name === 'Article' ? [...filters, param('status', enumeration(['DRAFT', 'PUBLISHED']))] : [param('q', str(2000))])] });
  const output = ref(name === 'Article' ? 'AdminArticle' : name);
  operation(privateBase + '/{id}', 'get', 'Read admin ' + resource, output);
  operation(privateBase, 'post', 'Create ' + resource, output, { status: 201, body: ref(name + 'Input') });
  operation(privateBase + '/{id}', 'put', 'Update ' + resource, output, { body: ref(name === 'Article' ? 'ArticleUpdate' : name + 'Input') });
  operation(privateBase + '/{id}', 'delete', 'Delete ' + resource, null, { status: 204 });
}
for (const action of ['publish', 'unpublish']) operation('/api/v1/admin/articles/{id}/' + action, 'post', action + ' article', ref('AdminArticle'), { body: obj({ expected_revision: int(1) }, ['expected_revision']) });
operation('/api/v1/admin/auth/csrf', 'get', 'Create/read CSRF token before login and after session rotation', obj({ token: str(), header_name: str() })).security = [];
operation('/api/v1/admin/auth/login', 'post', 'Login; rotates session and CSRF token', ref('Admin'), { body: obj({ username: str(100), password: str(200) }, ['username', 'password']) }).security = [];
operation('/api/v1/admin/auth/me', 'get', 'Read current admin', ref('Admin'));
operation('/api/v1/admin/auth/logout', 'post', 'Logout; accepts empty body', null, { status: 204 });
operation('/api/v1/admin/auth/password', 'post', 'Change password and revoke ALL sessions; login again', null, { status: 204, body: obj({ current_password: str(200), new_password: str(null, { minLength: 12, description: 'At most 72 UTF-8 bytes; different from current password' }) }, ['current_password', 'new_password']) });
operation('/api/v1/admin/media', 'post', 'Upload decoded JPEG/PNG; max 5 MiB and 16 MP', ref('MediaUpload'), { status: 201, multipart: true, body: obj({ file: str(null, { format: 'binary' }) }, ['file']) });
operation('/api/v1/admin/media', 'get', 'List media metadata for reuse', page(ref('Media')), { parameters: [...paging, param('usage', enumeration(['all', 'used', 'unused']))] });
operation('/api/v1/admin/media/{id}', 'delete', 'Delete unreferenced media; drafts also count as references', null, { status: 204 });
const media = operation('/api/v1/media/{id}', 'get', 'Read image attached to a public article, or any image with a valid admin session', null);
media.responses[200].content = { 'image/png': { schema: str(null, { format: 'binary' }) }, 'image/jpeg': { schema: str(null, { format: 'binary' }) } };
operation('/api/v1/offline-snapshot', 'get', 'Consistent public offline snapshot v1/v2', ref('Snapshot'), { parameters: [param('schema_version', enumeration(['1', '2'])), param('region_code', str(40)), param('If-None-Match', str(), 'header')], extraResponses: { 304: { description: 'ETag matches; empty body' } } });
paths['/api/v1/offline-snapshot'].get.responses[200].headers.ETag = { schema: str(), description: 'Quoted data_version, specific to schema version' };
operation('/api/v1/assistant/query', 'post', 'Ask educational question with verified citations', ref('ChatResponse'), { body: ref('Query') });
operation('/api/v1/assistant/query-with-image', 'post', 'Ask with image; JSON may be a field or an application/json file', ref('ChatResponse'), { multipart: true, body: obj({ request: ref('Query'), image: str(null, { format: 'binary' }) }, ['request', 'image']), encoding: { request: { contentType: 'application/json' }, image: { contentType: 'image/jpeg, image/png' } } });
operation('/api/v1/admin/audit-logs', 'get', 'Read admin actions, without bodies, passwords or chat', page(ref('Audit')), { parameters: [...paging, param('resource_type', enumeration(['articles', 'categories', 'sources', 'media', 'admin_users'])), param('resource_id', uuid)] });
const serviceStatus = obj({ status: enumeration(['ready', 'unavailable', 'not_configured']) }, ['status']);
operation('/api/v1/admin/system/status', 'get', 'Independent database and AI diagnostics', obj({ database: serviceStatus, ai: obj({ status: enumeration(['ready', 'unavailable', 'not_configured']), mode: enumeration(['extractive', 'grounded']), generation_configured: enumeration(['extractive', 'grounded']), document_count: int(0), snapshot_sync: obj({ status: enumeration(['pending', 'disabled', 'ready', 'unavailable']) }, ['status']) }, ['status']) }));
operation('/health/live', 'get', 'Process liveness; no database/session dependency', obj({ status: enumeration(['alive']) }));
operation('/health/ready', 'get', 'Database readiness; AI is optional', obj({ status: enumeration(['ready', 'unavailable']), database: enumeration(['ready', 'unavailable']) }), { extraResponses: { 503: { description: 'Database unavailable', content: { 'application/json': { schema: envelope(obj({ status: enumeration(['unavailable']), database: enumeration(['unavailable']) })) } } } } });

module.exports = { openapi: '3.1.0', info: { title: 'FirstAid API', version: '1.1.0', description: 'Node.js + PostgreSQL. Admin uses HttpOnly sessions and CSRF. See backend/OPERATIONS.md and shared contracts for publication rules.' }, servers: [{ url: '/' }], paths,
  components: { securitySchemes: { adminSession: { type: 'apiKey', in: 'cookie', name: 'JSESSIONID' } }, schemas } };
