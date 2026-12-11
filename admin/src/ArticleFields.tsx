import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { StepMediaEditor } from './StepMediaEditor';
import type { AdminApi } from './api';
import { Field, Notice } from './components';
import { illustrationCatalogue, StepIllustration } from './StepIllustration';
import { ageLabels, nullable, type Article, type Category, type Source, type Step } from './models';

export function ArticleFields({ article: a, categories, sources, change, api, onMediaBusy }: { article: Article; categories: Category[]; sources: Source[]; change: (article: Article) => void; api?: AdminApi; onMediaBusy?: (busy: boolean) => void }) {
  const set = (key: keyof Article, value: unknown) => change({ ...a, [key]: value });
  const updateStep = (index: number, key: keyof Step, value: unknown) => set('steps', a.steps.map((s, i) => i === index ? { ...s, [key]: value } : s));
  const reorder = (index: number, offset: number) => {
    const steps = [...a.steps]; [steps[index], steps[index + offset]] = [steps[index + offset], steps[index]];
    set('steps', steps.map((s, i) => ({ ...s, position: i + 1 })));
  };
  return <div className="article-fields">
    <section className="panel form-panel"><div className="section-title"><span className="section-index">01</span><div><h2>Thông tin bài</h2><p>Định danh, đối tượng và giới hạn áp dụng.</p></div></div><div className="form-grid">
      <div className="full"><Field label="Tiêu đề" required><input id="field-title" value={a.title} onChange={e => set('title', e.target.value)}/></Field></div>
      <Field label="Danh mục" required><select id="field-category_id" value={a.category_id} onChange={e => set('category_id', e.target.value)}><option value="">Chọn danh mục</option>{categories.map(c => <option key={c.id} value={c.id}>{c.code} · {c.name}{!c.is_active ? ' (ngừng sử dụng)' : ''}</option>)}</select></Field>
      <Field label="Đối tượng"><select value={a.age_group} onChange={e => set('age_group', e.target.value)}>{Object.entries(ageLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
      <Field label="Đường dẫn (slug)" required><input id="field-slug" value={a.slug} onChange={e => set('slug', e.target.value)}/></Field>
      <Field label="Mã biến thể" required hint="Mã ổn định trong danh mục, ví dụ adult_basic."><input id="field-variant_key" value={a.variant_key} onChange={e => set('variant_key', e.target.value)}/></Field>
      <div className="full"><Field label="Phạm vi áp dụng" hint="Nêu rõ độ tuổi theo nguồn và ngoại lệ; không bao gồm nhũ nhi."><textarea id="field-applies_to" rows={3} value={a.applies_to} onChange={e => set('applies_to', e.target.value)}/></Field></div>
      <div className="full"><Field label="Tóm tắt"><textarea id="field-summary" rows={3} value={a.summary} onChange={e => set('summary', e.target.value)}/></Field></div>
    </div></section>
    <section className="panel form-panel"><div className="section-title"><span className="section-index">02</span><div><h2>Nội dung hướng dẫn</h2><p>Mỗi dòng một ý. Các chế độ đọc dùng chung nội dung này.</p></div></div><div className="form-grid">{(['recognition', 'quick_actions', 'warnings', 'seek_help'] as const).map((key, i) => <Field key={key} label={['Dấu hiệu nhận biết', 'Cần làm ngay', 'Điều cần tránh', 'Khi cần trợ giúp'][i]}><textarea id={`field-${key}`} rows={5} value={a[key].join('\n')} onChange={e => set(key, e.target.value.split('\n'))}/></Field>)}</div></section>
    <section className="panel form-panel" id="field-steps" tabIndex={-1}><div className="section-title"><span className="section-index">03</span><div><h2>Các bước thực hiện</h2><p>Thứ tự liên tiếp, có hướng dẫn đầy đủ bằng chữ.</p></div></div>
      {a.steps.map((s, i) => <div className="step-editor" key={s.id || `new-${i}`}><div className="step-toolbar"><strong><span className="step-number">{i + 1}</span>Bước {i + 1}</strong><div className="actions"><button type="button" className="icon-button" disabled={i === 0} aria-label={`Đưa bước ${i + 1} lên`} onClick={() => reorder(i, -1)}><ArrowUp size={17}/></button><button type="button" className="icon-button" disabled={i === a.steps.length - 1} aria-label={`Đưa bước ${i + 1} xuống`} onClick={() => reorder(i, 1)}><ArrowDown size={17}/></button><button type="button" className="icon-button destructive-text" aria-label={`Xóa bước ${i + 1}`} onClick={() => set('steps', a.steps.filter((_, n) => n !== i).map((step, n) => ({ ...step, position: n + 1 })))}><Trash2 size={17}/></button></div></div>
        <Field label={`Tên bước ${i + 1}`} required><input id={`field-steps.${i}.title`} value={s.title} onChange={e => updateStep(i, 'title', e.target.value)}/></Field>
        <Field label={`Hướng dẫn bước ${i + 1}`} required><textarea id={`field-steps.${i}.instruction`} rows={4} value={s.instruction} onChange={e => updateStep(i, 'instruction', e.target.value)}/></Field>
        <Field label={`Minh họa bước ${i + 1}`} hint="Biểu tượng nhắc nhớ hành động, không mô tả tư thế thực hiện.">
          <select value={s.asset_key || ''} onChange={e => {
            const selected = illustrationCatalogue.find(d => d.assetKey === e.target.value);
            set('steps', a.steps.map((item, n) => n === i ? { ...item, asset_key: selected?.assetKey || null, alt_text: selected?.caption || null } : item));
          }}>
            <option value="">Không dùng minh họa</option>
            {s.asset_key && !illustrationCatalogue.some(d => d.assetKey === s.asset_key) && <option value={s.asset_key}>Hình không có trong thư viện</option>}
            {illustrationCatalogue.map(d => <option key={d.assetKey} value={d.assetKey}>{d.label} — {d.caption}</option>)}
          </select>
        </Field>
        <StepIllustration step={s}/><StepMediaEditor step={s} api={api} onBusy={onMediaBusy} change={next => set('steps', a.steps.map((item, n) => n === i ? next : item))}/>
        <details><summary>Minh họa và khả năng tiếp cận</summary><div className="form-grid"><Field label="URL ảnh bổ sung (HTTPS)"><input id={`field-steps.${i}.image_url`} value={s.image_url || ''} onChange={e => updateStep(i, 'image_url', nullable(e.target.value))}/></Field><div className="full"><Field label="Mô tả hình" hint="Không bắt buộc."><input id={`field-steps.${i}.alt_text`} value={s.alt_text || ''} onChange={e => updateStep(i, 'alt_text', nullable(e.target.value))}/></Field></div></div></details>
      </div>)}
      <button type="button" className="add-button" onClick={() => set('steps', [...a.steps, { position: a.steps.length + 1, title: '', instruction: '', asset_key: null, image_url: null, alt_text: null }])}><Plus size={17}/>Thêm bước</button>
    </section>
    <section className="panel form-panel" id="field-references" tabIndex={-1}><div className="section-title"><span className="section-index">04</span><div><h2>Nguồn tham chiếu</h2><p>Trang PDF phục vụ đối chiếu nội bộ; nguồn web không có số trang.</p></div></div>
      {a.references.map((r, i) => { const source = sources.find(s => s.id === r.source_id); const update = (key: string, value: unknown) => set('references', a.references.map((item, n) => n === i ? { ...item, [key]: value } : item)); return <div className="reference-editor" key={i}><div className="step-toolbar"><strong>Nguồn {i + 1}</strong><button type="button" className="icon-button destructive-text" aria-label={`Xóa nguồn ${i + 1}`} onClick={() => set('references', a.references.filter((_, n) => n !== i))}><Trash2 size={17}/></button></div><Field label="Tài liệu"><select id={`field-references.${i}.source_id`} value={r.source_id} onChange={e => { const selected = sources.find(s => s.id === e.target.value); set('references', a.references.map((item, n) => n === i ? { ...item, source_id: e.target.value, page_start: selected?.media_type === 'WEB' ? null : 1, page_end: selected?.media_type === 'WEB' ? null : 1 } : item)); }}><option value="">Chọn nguồn</option>{sources.map(s => <option key={s.id} value={s.id}>{s.code} · {s.title}{!s.is_active ? ' (ngừng sử dụng)' : ''}</option>)}</select></Field><div className="form-grid">{source?.media_type !== 'WEB' && (['page_start', 'page_end'] as const).map((key, n) => <Field key={key} label={n === 0 ? 'Từ trang PDF' : 'Đến trang PDF'}><input id={`field-references.${i}.${key}`} type="number" min="1" max={source?.page_count || undefined} value={r[key] ?? ''} onChange={e => update(key, e.target.value === '' ? null : Number(e.target.value))}/></Field>)}<Field label="Section tham chiếu"><input value={r.section_key} onChange={e => update('section_key', e.target.value)}/></Field><Field label="Ghi chú đối chiếu"><input value={r.note} onChange={e => update('note', e.target.value)}/></Field></div></div>; })}
      <button type="button" className="add-button" onClick={() => set('references', [...a.references, { source_id: '', page_start: null, page_end: null, section_key: 'all', note: '' }])}><Plus size={17}/>Thêm nguồn tham chiếu</button>
    </section>
    <section className="panel form-panel"><div className="section-title"><span className="section-index">05</span><div><h2>Kiểm tra và xuất bản</h2><p>Xác nhận biên soạn trong phạm vi đồ án.</p></div></div><Notice>Việc kiểm tra biểu mẫu không thay thế đối chiếu tài liệu và không chứng nhận thẩm định y khoa.</Notice><label className="checkbox"><input id="field-content_checked" type="checkbox" checked={a.content_checked} onChange={e => set('content_checked', e.target.checked)}/><span>Tôi đã đối chiếu toàn bộ nội dung, đối tượng và nguồn của bản này.</span></label><small>Thời điểm xác nhận và revision được máy chủ ghi nhận khi lưu. Lưu sửa bài đã xuất bản sẽ đưa bài về nháp và xóa xác nhận cũ.</small></section>
  </div>;
}
