import { useEffect, useState } from 'react';
import type { AdminApi } from './api';
import { Busy, Errors, Field, Notice } from './components';
import type { AuditEntry, Page, SystemStatus } from './models';

export function PasswordSettings({ api, onChanged, setDirty }: { api: AdminApi; onChanged: () => void; setDirty: (dirty: boolean) => void }) {
  const [current, setCurrent] = useState(''); const [next, setNext] = useState(''); const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState<unknown>(); const [validation, setValidation] = useState('');
  return <section className="panel operations-panel password-panel"><h1>Đổi mật khẩu</h1><p>Sau khi đổi thành công, mọi phiên quản trị sẽ kết thúc. Đăng nhập lại bằng mật khẩu mới.</p>
    <Errors error={error} refresh={() => { void api.refreshCsrf().then(() => setError(undefined)).catch(setError); }}/>
    {validation && <Notice kind="error">{validation}</Notice>}
    <form onSubmit={async e => {
      e.preventDefault(); if (busy) return; setValidation(''); setError(undefined);
      if (next.length < 12 || new TextEncoder().encode(next).length > 72) { setValidation('Mật khẩu mới cần ít nhất 12 ký tự và tối đa 72 byte UTF-8.'); return; }
      if (next !== repeat) { setValidation('Hai lần nhập mật khẩu mới chưa khớp.'); return; }
      setBusy(true);
      try { await api.changePassword(current, next); setCurrent(''); setNext(''); setRepeat(''); setDirty(false); onChanged(); }
      catch (err) { setCurrent(''); setError(err); } finally { setBusy(false); }
    }}><fieldset disabled={busy} className="editor-fieldset">
      <Field label="Mật khẩu hiện tại" required><input required type="password" autoComplete="current-password" value={current} onChange={e => { setCurrent(e.target.value); setDirty(true); }}/></Field>
      <Field label="Mật khẩu mới" required hint="Ít nhất 12 ký tự; tối đa 72 byte UTF-8."><input required type="password" autoComplete="new-password" value={next} onChange={e => { setNext(e.target.value); setDirty(true); }}/></Field>
      <Field label="Nhập lại mật khẩu mới" required><input required type="password" autoComplete="new-password" value={repeat} onChange={e => { setRepeat(e.target.value); setDirty(true); }}/></Field>
      <button className="primary" disabled={busy || !current || !next || !repeat}>{busy ? 'Đang đổi mật khẩu…' : 'Đổi mật khẩu và đăng nhập lại'}</button>
    </fieldset></form></section>;
}
const actionLabels: Record<string, string> = { login: 'Đăng nhập', logout: 'Đăng xuất', create: 'Tạo mới', update: 'Cập nhật', delete: 'Xóa', publish: 'Xuất bản', unpublish: 'Gỡ xuất bản', upload: 'Tải ảnh', password_change: 'Đổi mật khẩu', password_reset: 'Đặt lại mật khẩu' };
const typeLabels: Record<string, string> = { articles: 'Bài sơ cứu', categories: 'Danh mục', sources: 'Nguồn', media: 'Ảnh', admin_users: 'Tài khoản' };
export function AuditLog({ api }: { api: AdminApi }) {
  const [data, setData] = useState<Page<AuditEntry> | null>(null); const [page, setPage] = useState(1); const [type, setType] = useState('');
  const [reload, setReload] = useState(0); const [error, setError] = useState<unknown>(); const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true; setLoading(true); setError(undefined); setData(null);
    api.auditLogs(page, type).then(value => { if (active) setData(value); }).catch(e => { if (active) setError(e); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [api, page, type, reload]);
  return <section className="panel operations-panel"><h1>Nhật ký quản trị</h1><div className="actions"><label>Loại dữ liệu<select value={type} onChange={e => { setType(e.target.value); setPage(1); }}><option value="">Tất cả</option>{Object.entries(typeLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><button onClick={() => setReload(n => n + 1)} disabled={loading}>Tải lại nhật ký</button></div><Errors error={error}/>
    {loading ? <Busy/> : data && <><div className="table-scroll"><table><thead><tr><th>Thời gian</th><th>Người thực hiện</th><th>Thao tác</th><th>Dữ liệu</th></tr></thead><tbody>{data.items.map(entry => <tr key={entry.id}><td>{new Date(entry.created_at).toLocaleString('vi-VN')}</td><td>{entry.actor_name}</td><td>{actionLabels[entry.action] || entry.action}</td><td>{typeLabels[entry.resource_type] || entry.resource_type}<small className="break-word">{entry.resource_id}</small></td></tr>)}</tbody></table></div>{!data.items.length && <p>Chưa có thao tác phù hợp.</p>}<div className="pagination"><span>{data.total} bản ghi · Trang {page}</span><div className="actions"><button disabled={page === 1} onClick={() => setPage(n => n - 1)}>Trang trước</button><button disabled={page * data.page_size >= data.total} onClick={() => setPage(n => n + 1)}>Trang tiếp</button></div></div></>}
  </section>;
}
const statusLabels: Record<string, string> = { ready: 'Sẵn sàng', unavailable: 'Chưa sẵn sàng', not_configured: 'Chưa cấu hình', pending: 'Đang đồng bộ', disabled: 'Chưa bật' };
export function SystemHealth({ api }: { api: AdminApi }) {
  const [data, setData] = useState<SystemStatus | null>(null); const [error, setError] = useState<unknown>(); const [reload, setReload] = useState(0); const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true; setLoading(true); setError(undefined); setData(null);
    api.systemStatus().then(value => { if (active) setData(value); }).catch(e => { if (active) setError(e); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [api, reload]);
  return <section className="panel operations-panel"><h1>Trạng thái hệ thống</h1><button disabled={loading} onClick={() => setReload(n => n + 1)}>Kiểm tra lại</button><Errors error={error}/>{loading ? <Busy/> : data && <div className="system-grid"><div><h2>Cơ sở dữ liệu</h2><p>{statusLabels[data.database.status] || 'Không xác định'}</p></div><div><h2>Trợ lý AI</h2><p>{statusLabels[data.ai.status] || 'Không xác định'}</p>{data.ai.mode && <p>{data.ai.mode === 'grounded' ? 'Đã cấu hình mô hình sinh câu trả lời có kiểm nguồn.' : 'Trích nội dung từ tài liệu; chưa bật mô hình sinh câu trả lời.'}</p>}{data.ai.generation_configured === 'grounded' && data.ai.mode === 'extractive' && <Notice kind="error">Cấu hình mô hình chưa khởi tạo được. Kiểm tra cấu hình dịch vụ AI.</Notice>}{data.ai.document_count !== undefined && <p>{data.ai.document_count} bài trong bộ dữ liệu AI</p>}{data.ai.snapshot_sync && <p>Đồng bộ nội dung: {statusLabels[data.ai.snapshot_sync.status] || 'Không xác định'}</p>}</div></div>}</section>;
}
