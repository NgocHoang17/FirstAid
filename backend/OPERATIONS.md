# Vận hành backend Node.js

API dùng PostgreSQL, giữ hợp đồng nghiệp vụ của mobile. Các chức năng quản trị có giao diện trong Admin và API; reset mật khẩu có CLI riêng. Đặc tả máy đọc được: `GET /api/v1/openapi.json` (OpenAPI 3.1).

## Theo dõi dịch vụ

| Endpoint | Quyền | Kết quả |
| --- | --- | --- |
| `GET /health/live` | Public | Tiến trình sống; không truy cập DB hoặc session |
| `GET /health/ready` | Public | 200 nếu DB phục vụ được; 503 nếu lỗi; AI không quyết định readiness |
| `GET /api/v1/admin/system/status` | Admin | Trạng thái DB và AI riêng biệt: `ready`, `unavailable`, `not_configured` |
| `GET /api/v1/openapi.json` | Public | Đặc tả API; không cần DB |

Khi AI sẵn sàng, diagnostics bổ sung `mode`, `generation_configured`, `document_count` và `snapshot_sync.status` đã lọc. Màn **Trạng thái hệ thống** hiển thị các trường này để phân biệt trích tài liệu và cấu hình mô hình. Không chuyển tiếp token, URL hay trường tùy ý của dịch vụ AI.

Request nhận một UUID do server sinh tại `X-Trace-Id`, cũng là `meta.trace_id` trong envelope. Access log JSON có event, trace ID, HTTP method, route template, status, thời gian và mã lỗi. Không ghi query string, body, cookie, mật khẩu, token, IP, nội dung chat hoặc ảnh. Cấu hình nơi thu log theo môi trường triển khai.

FastAPI chạy trong mạng nội bộ, cùng `AI_INTERNAL_TOKEN` với Node. Launcher dùng snapshot v2. `AI_SNAPSHOT_POLL_SECONDS` của FastAPI mặc định 30, nhận số nguyên 1–300; kiểm thử dùng 1 giây. Khi refresh lỗi, AI giữ corpus cũ; gateway vẫn đối chiếu citation với DB trước khi trả lời.

## Mật khẩu Admin

Sau khi lấy CSRF token và đăng nhập, gọi `POST /api/v1/admin/auth/password`, header `X-CSRF-TOKEN`, JSON:

```json
{"current_password":"<mật khẩu hiện tại>","new_password":"<mật khẩu mới>"}
```

Mật khẩu mới dài ít nhất 12 ký tự, tối đa 72 byte UTF-8 và khác mật khẩu hiện tại. Thành công trả 204 và hủy mọi session của tài khoản, kể cả phiên ở thiết bị khác; cần đăng nhập lại và lấy CSRF token mới. Giới hạn 5 lần đổi/10 phút/tài khoản/tiến trình. Truy cập media riêng cũng kiểm phiên bản session.

Khi quên mật khẩu, người có quyền vận hành máy chủ dùng CLI, từ `backend/`:

```powershell
$securePassword = Read-Host 'Mật khẩu mới' -AsSecureString
$credential = [System.Management.Automation.PSCredential]::new('unused', $securePassword)
$env:FIRSTAID_NEW_ADMIN_PASSWORD = $credential.GetNetworkCredential().Password
try { npm.cmd run admin:reset-password -- firstaid_admin }
finally { Remove-Item Env:FIRSTAID_NEW_ADMIN_PASSWORD -ErrorAction SilentlyContinue }
```

CLI dùng cấu hình DB/SESSION_SECRET của backend, không nhận mật khẩu qua argv, không in mật khẩu và không tự tạo tài khoản chưa tồn tại. Reset cũng vô hiệu mọi phiên. `ADMIN_SEED_PASSWORD` chỉ tạo tài khoản lần đầu, không phải cơ chế reset. Với launcher local, cập nhật `admin_password` trong `.local/credentials.json` khi muốn bước verify dùng mật khẩu đã đổi; thao tác này không tự đổi mật khẩu trong DB.

## Thư viện media

- `GET /api/v1/admin/media?page=1&page_size=20&usage=all`: danh sách metadata gồm `id`, `url`, kích thước, `size_bytes`, `created_at`, `in_use`. `usage` nhận `all`, `used`, `unused`; page_size tối đa 100.
- Tái sử dụng ảnh bằng cách gắn `media_id` vào `steps[].images[]` khi lưu bài. Backend luôn tạo lại URL, không tin URL do client gửi.
- `DELETE /api/v1/admin/media/:id` cần CSRF. Chỉ xóa ảnh không còn được bài nào tham chiếu, kể cả DRAFT. Ảnh đang dùng trả 409 `RESOURCE_IN_USE`; ID không tồn tại trả 404. Khóa hàng phối hợp với transaction lưu bài để tránh xóa đồng thời với việc gắn ảnh.

## Nhật ký quản trị

`GET /api/v1/admin/audit-logs?page=1&page_size=20&resource_type=articles&resource_id=<UUID>` cần session Admin. Các filter đều tùy chọn; resource_type nhận `articles`, `categories`, `sources`, `media`, `admin_users`.

Mỗi bản ghi có actor, action, resource ID, trace ID và thời gian UTC. Ghi create/update/delete/publish/unpublish/upload cùng transaction nghiệp vụ: rollback không để lại audit thành công. Đăng nhập, đăng xuất, đổi/reset mật khẩu cũng có nhật ký. Không sao chép nội dung bài, password, hash, token, chat hoặc ảnh vào audit. API chỉ cho đọc; không cung cấp sửa/xóa audit.

## Sao lưu và khôi phục

Từ thư mục gốc, dùng môi trường Python đã cài `tools/runtime-requirements.txt` và bộ công cụ PostgreSQL cùng major version với server hoặc mới hơn:

```powershell
$env:FIRSTAID_PG_BIN='C:/Program Files/PostgreSQL/17/bin'
ai/.venv/Scripts/python.exe tools/backup_local.py
ai/.venv/Scripts/python.exe tools/backup_local.py --restore .local/backups/<tên>.dump --target-database firstaid_restored
```

Cấu hình ưu tiên `DATABASE_URL`/`DB_URL`, `DB_USER`/`DB_PASSWORD` từ môi trường hoặc `backend/.env`; nếu không có URL thì dùng `.local/credentials.json`. Không đưa URL chứa mật khẩu lên command line. `FIRSTAID_PG_BIN` có thể bỏ khi launcher đã lưu `postgres_bin`, các binary ở PATH hoặc PostgreSQL portable đã có. Launcher lưu đường dẫn đã chọn và chặn dùng binary khác major version với dữ liệu local.

Backup mặc định tạo `.dump` và `.manifest.json` trong `.local/backups`, không ghi đè file cũ. `--output <đường dẫn mới>` chọn đích khác. Snapshot PostgreSQL bảo đảm dump và manifest cùng thời điểm; manifest lưu số hàng và SHA-256 dữ liệu của từng bảng, gồm media, revision, cấu hình, tài khoản và lịch sử migration. Sau backup, công cụ restore vào DB tạm, đối chiếu toàn bộ bảng rồi xóa đúng DB tạm vừa tạo. Tài khoản cần CREATEDB để verify/restore. Có thể dùng `--no-verify` khi tài khoản chỉ có quyền backup; khi đó chưa được xác nhận khôi phục.

Restore kiểm checksum archive và dữ liệu từng bảng; chỉ nhận tên DB mới chưa tồn tại, không ghi đè DB đang dùng. Phiên Admin được xóa sau khi kiểm để buộc đăng nhập lại. Trỏ Node tới DB mới và chạy readiness/smoke trước khi chuyển môi trường. Dump chứa dữ liệu và password hash: lưu ở nơi chỉ người vận hành truy cập; không commit dump, manifest hoặc credentials. Backup không tự bao gồm file cấu hình, SESSION_SECRET, khóa AI và role hệ thống PostgreSQL.

## Migration V5 và kiểm thử

V5 thêm giới hạn mã FA01–FA18, session version và bảng audit. Nếu DB cũ có mã khác, migration dừng và rollback; người vận hành phải đối chiếu nội dung rồi sửa mã/tham chiếu trên bản sao đã backup. Không tự xóa dữ liệu hoặc đổi nhóm bài. V1–V4 giữ nguyên checksum. Khi áp dụng V5, các phiên Node cũ chưa có version phải đăng nhập lại.

```powershell
cd backend
npm.cmd test
$env:TEST_DATABASE_URL='postgresql://test_user:test_password@127.0.0.1:5432/firstaid_test'
npm.cmd run test:integration
$env:FIRSTAID_PYTHON=(Resolve-Path ../ai/.venv/Scripts/python.exe).Path
npm.cmd run test:system
cd ..
ai/.venv/Scripts/python.exe -m pytest ai/tests tools/tests -q
```

Chỉ dùng DB thử. Integration Node tạo schema UUID riêng; test backup tạo database UUID riêng và cần CREATEDB. System test khởi động FastAPI thật bằng port ngẫu nhiên, kiểm chat/citation, stale evidence, ETag, publish/unpublish refresh và multipart, rồi dừng tiến trình và dọn dữ liệu test. CI thực hiện các nhóm này trên PostgreSQL 16, kiểm thử/build/browser Admin và analyze/test/APK debug Flutter. Biến `FIRSTAID_TEST_SNAPSHOTS` chuyển fixture từ system test sang Flutter để ca xuất bản/gỡ bài luôn chạy trong CI. Không dùng Gemini key cho CI mặc định.

Kiểm Android thật và chất lượng Gemini thật cần emulator/thiết bị cùng khóa/model hợp lệ; các ca local không chứng nhận hai phần này. Bộ đánh giá Gemini ở `ai/evaluation/`, hướng dẫn trong `ai/GROUNDED_GENERATION.md`.
