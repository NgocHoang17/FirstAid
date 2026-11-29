import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { AdminApi, ApiError } from './api';
import { AuditLog, PasswordSettings, SystemHealth } from './Operations';
import { MediaLibrary } from './MediaLibrary';
import { StepMediaEditor } from './StepMediaEditor';
import type { Confirmation } from './components';
import type { MediaAsset, Step } from './models';

it('validates password confirmation and preserves the form after a wrong current password', async () => {
  const api = new AdminApi(), user = userEvent.setup(), changed = vi.fn();
  const change = vi.spyOn(api, 'changePassword').mockRejectedValueOnce(new ApiError(401, 'INVALID_CREDENTIALS', 'Mật khẩu hiện tại không đúng')).mockResolvedValue(undefined);
  render(<PasswordSettings api={api} onChanged={changed} setDirty={() => {}}/>);
  await user.type(screen.getByLabelText('Mật khẩu hiện tại'), 'old');
  await user.type(screen.getByLabelText('Mật khẩu mới'), 'new-password-123');
  await user.type(screen.getByLabelText('Nhập lại mật khẩu mới'), 'mismatch');
  await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu và đăng nhập lại' }));
  expect(change).not.toHaveBeenCalled(); expect(await screen.findByText('Hai lần nhập mật khẩu mới chưa khớp.')).toBeInTheDocument();
  await user.clear(screen.getByLabelText('Nhập lại mật khẩu mới')); await user.type(screen.getByLabelText('Nhập lại mật khẩu mới'), 'new-password-123');
  await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu và đăng nhập lại' }));
  expect(await screen.findByText('Mật khẩu hiện tại không đúng')).toBeInTheDocument(); expect(screen.getByLabelText('Mật khẩu mới')).toHaveValue('new-password-123');
  await user.type(screen.getByLabelText('Mật khẩu hiện tại'), 'correct'); await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu và đăng nhập lại' }));
  await waitFor(() => expect(changed).toHaveBeenCalledOnce());
});
const media: MediaAsset = { id: 'm1', url: '/api/v1/media/m1', mime_type: 'image/png', width: 16, height: 16, size_bytes: 100, in_use: false, created_at: '' };
it('reuses an existing image without uploading and requires a new accessible description', async () => {
  const api = new AdminApi(), user = userEvent.setup();
  vi.spyOn(api, 'media').mockResolvedValue({ items: [media], total: 1, page: 1, page_size: 12 });
  const upload = vi.spyOn(api, 'uploadImage');
  function Harness() { const [step, change] = useState({ images: [] } as unknown as Step); return <StepMediaEditor api={api} step={step} change={change}/>; }
  render(<Harness/>); await user.click(screen.getByRole('button', { name: 'Chọn ảnh đã tải lên' }));
  await user.click(await screen.findByRole('button', { name: 'Dùng ảnh này' }));
  expect(screen.getByLabelText('Mô tả ảnh 1')).toHaveValue(''); expect(upload).not.toHaveBeenCalled();
});
it('blocks deletion of used media and displays a server conflict when usage changes', async () => {
  const api = new AdminApi(), user = userEvent.setup(); let confirmation: Confirmation | undefined;
  vi.spyOn(api, 'media').mockResolvedValue({ items: [media, { ...media, id: 'm2', in_use: true }], total: 2, page: 1, page_size: 12 });
  vi.spyOn(api, 'removeMedia').mockRejectedValue(new ApiError(409, 'RESOURCE_IN_USE', 'In use'));
  render(<MediaLibrary api={api} confirm={value => { confirmation = value; }}/>);
  const buttons = await screen.findAllByRole('button', { name: 'Xóa ảnh' }); expect(buttons[1]).toBeDisabled();
  await user.click(buttons[0]); await confirmation!.action();
  expect(await screen.findByRole('alert')).toHaveTextContent('Dữ liệu còn được tham chiếu');
});
it('filters and paginates audit records and reports the actual AI mode', async () => {
  const api = new AdminApi(), user = userEvent.setup();
  const logs = vi.spyOn(api, 'auditLogs').mockResolvedValue({ items: [], total: 21, page: 1, page_size: 20 });
  const view = render(<AuditLog api={api}/>);
  await user.click(await screen.findByRole('button', { name: 'Trang tiếp' })); await waitFor(() => expect(logs).toHaveBeenLastCalledWith(2, ''));
  await user.selectOptions(screen.getByLabelText('Loại dữ liệu'), 'media'); await waitFor(() => expect(logs).toHaveBeenLastCalledWith(1, 'media'));
  view.unmount(); vi.spyOn(api, 'systemStatus').mockResolvedValue({ database: { status: 'ready' }, ai: { status: 'ready', mode: 'extractive', document_count: 24 } });
  render(<SystemHealth api={api}/>); expect(await screen.findByText('24 bài trong bộ dữ liệu AI')).toBeInTheDocument();
  expect(screen.getByText('Trích nội dung từ tài liệu; chưa bật mô hình sinh câu trả lời.')).toBeInTheDocument();
});
