import { useEffect, useState } from 'react';
import type { AdminApi } from './api';
import { Busy, Errors, type Confirmation } from './components';
import type { MediaAsset, MediaUsage, Page } from './models';

export function MediaLibrary({ api, choose, excluded = [], confirm, notify }: {
  api: AdminApi; choose?: (media: MediaAsset) => void; excluded?: string[];
  confirm?: (value: Confirmation) => void; notify?: (message: string) => void;
}) {
  const [data, setData] = useState<Page<MediaAsset> | null>(null);
  const [page, setPage] = useState(1); const [usage, setUsage] = useState<MediaUsage>('all');
  const [reload, setReload] = useState(0); const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false); const [error, setError] = useState<unknown>();
  useEffect(() => {
    let active = true; setLoading(true); setError(undefined); setData(null);
    api.media(page, usage).then(result => {
      if (!active) return;
      if (!result.items.length && page > 1) setPage(n => n - 1); else setData(result);
    }).catch(e => { if (active) setError(e); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [api, page, usage, reload]);
  const remove = (media: MediaAsset) => confirm?.({ title: 'Xóa ảnh khỏi thư viện?', description: 'Ảnh sẽ bị xóa vĩnh viễn. Máy chủ kiểm tra lại và từ chối nếu ảnh đang được bài viết sử dụng.', confirmLabel: 'Xóa ảnh', danger: true, action: async () => {
    setBusy(true); setError(undefined);
    try { await api.removeMedia(media.id); notify?.('Đã xóa ảnh chưa sử dụng.'); setReload(n => n + 1); }
    catch (e) { setError(e); } finally { setBusy(false); }
  } });
  return <section aria-label="Thư viện ảnh" className="panel operations-panel">
    <div className="actions"><label>Trạng thái sử dụng<select value={usage} disabled={busy} onChange={e => { setUsage(e.target.value as MediaUsage); setPage(1); }}><option value="all">Tất cả ảnh</option><option value="used">Đang sử dụng</option><option value="unused">Chưa sử dụng</option></select></label><button type="button" disabled={loading || busy} onClick={() => setReload(n => n + 1)}>Tải lại ảnh</button></div>
    <Errors error={error} refresh={() => { void api.refreshCsrf().then(() => setError(undefined)).catch(setError); }}/>
    {loading ? <Busy/> : data && <>
      {!data.items.length && <p>Chưa có ảnh phù hợp. Bạn có thể tải ảnh từ phần biên tập bước.</p>}
      <div className="media-library-grid">{data.items.map(media => <article className="library-image" key={media.id}>
        <img src={media.url} alt="Ảnh trong thư viện, cần thêm mô tả khi đưa vào bài" loading="lazy"/>
        <p>{media.width} × {media.height} · {Math.ceil(media.size_bytes / 1024)} KiB<br/>{media.in_use ? 'Đang được bài viết sử dụng' : 'Chưa được bài viết sử dụng'}</p>
        {choose ? <button type="button" disabled={excluded.includes(media.id)} onClick={() => choose(media)}>{excluded.includes(media.id) ? 'Đã thêm vào bước' : 'Dùng ảnh này'}</button>
          : <button type="button" className="destructive-text" disabled={busy || media.in_use} onClick={() => remove(media)}>Xóa ảnh</button>}
      </article>)}</div>
      <div className="pagination"><span>{data.total} ảnh · Trang {page}</span><div className="actions"><button type="button" disabled={loading || busy || page === 1} onClick={() => setPage(n => n - 1)}>Trang trước</button><button type="button" disabled={loading || busy || page * data.page_size >= data.total} onClick={() => setPage(n => n + 1)}>Trang tiếp</button></div></div>
    </>}
  </section>;
}
