# Triển khai AI FirstAid

Mobile gọi Node.js; Node chuyển câu hỏi/ảnh đến FastAPI. FastAPI lấy các bài PUBLISHED đã kiểm nguồn từ snapshot backend và trả citation. Tài khoản Admin và PostgreSQL thuộc Node, Gemini key chỉ thuộc tiến trình AI. Không cần thay giao diện mobile hoặc Admin.

## Chạy cùng dự án trên Windows

Từ thư mục gốc:

```powershell
tools/start-local.ps1
```

Launcher dựng corpus từ snapshot v2 của Node, giữ database đã chỉnh và tự khởi động lại AI khi source/config thay đổi. AI kiểm ETag định kỳ; bản mới chỉ thay engine sau khi validate và ghi artifact nguyên tử. Nếu backend lỗi, AI giữ bản cũ; Node vẫn từ chối citation của bài đã gỡ hoặc revision đã đổi.

Chế độ mặc định `extractive` trả nội dung từ tài liệu, không gọi mô hình cloud. Cấu hình tường minh:

```powershell
ai/.venv/Scripts/python.exe ai/tools/configure.py --mode extractive
```

## Bật Gemini

```powershell
ai/.venv/Scripts/python.exe ai/tools/configure.py --mode grounded --model gemini-3.8-flash --set-key
ai/.venv/Scripts/python.exe ai/tools/configure.py --check-provider --model gemini-3.8-flash
tools/start-local.ps1 -Stop
tools/start-local.ps1
ai/.venv/Scripts/python.exe ai/tools/cloud_smoke.py --images
```

`--set-key` nhập kín, không đưa khóa vào command line/chat hoặc JSON. Khóa nằm trong `.local/gemini-key.txt`, cấu hình trong `.local/generation.json`; cả hai được Git bỏ qua. `GEMINI_API_KEY` từ môi trường ưu tiên hơn file. Không đưa khóa vào Flutter hoặc Node.

`--check-provider` chỉ kiểm quyền truy cập model qua metadata API, chưa chứng minh đã sinh câu trả lời. `cloud_smoke.py` gửi các câu hỏi giáo dục mẫu qua Node, yêu cầu văn bản thực sự có `generation_mode=grounded` và citation khớp snapshot; extractive fallback làm ca kiểm cloud thất bại. `--images` kiểm thêm ảnh minh họa có sẵn. Báo cáo không lưu câu hỏi/câu trả lời, mặc định `.local/reports/cloud-smoke.json`. Lượt soạn và kiểm bằng chứng có thể phát sinh chi phí Gemini; chỉ chạy khi chủ động kiểm cloud.

Model mẫu được đối chiếu với [danh sách model Google](https://ai.google.dev/gemini-api/docs/models). REST dùng [structured output](https://ai.google.dev/gemini-api/docs/structured-output) và [inline image](https://ai.google.dev/gemini-api/docs/image-understanding). Có thể đổi model theo quyền project. Báo cáo cloud smoke tách p50/p95 cho văn bản và ảnh, kèm số mẫu, data_version và corpus_version; loại lượt chuyển hướng khẩn cấp local khỏi số đo xử lý văn bản AI. Mẫu ít chỉ phục vụ kiểm tích hợp. Khi nghiệm thu cần ghi thêm phần cứng server/model thực tế và đánh giá chất lượng diễn giải độc lập theo [phương pháp đánh giá](evaluation/README.md).

## Chạy FastAPI bằng Docker

```powershell
Copy-Item ai/.env.example ai/.env
# Sửa ai/.env, đặc biệt AI_INTERNAL_TOKEN phải trùng Node.
docker compose --project-directory ai --env-file ai/.env -f ai/compose.yaml up --build -d
docker compose --project-directory ai --env-file ai/.env -f ai/compose.yaml ps
```

Docker dùng dependency runtime đã khóa phiên bản, chạy user không phải root, filesystem chỉ đọc và volume `corpus` để giữ artifact. Không copy `.env`, `.venv`, khóa, log hoặc tài liệu nguồn vào image. Compose chỉ mở cổng AI trên loopback. Nếu AI native của launcher đang dùng cổng 8001, đặt `AI_PORT=8002` và đổi `AI_BASE_URL` của Node thành `http://127.0.0.1:8002`, rồi khởi động lại Node theo cấu hình đó. Launcher đầy đủ quản lý AI native, vì vậy dùng cách chạy riêng từng thành phần khi chọn Docker.

Mặc định container lấy snapshot qua `host.docker.internal:8080`. Nếu Docker không truy cập được Node đang bind loopback, cấu hình Node lắng nghe địa chỉ mạng riêng phù hợp, ví dụ `HOST=0.0.0.0`, và giới hạn quyền truy cập mạng theo môi trường. Trên server, ưu tiên đặt Node/AI trong cùng mạng riêng và đặt `AI_PUBLIC_SNAPSHOT_URL` theo DNS nội bộ. Không public cổng AI hoặc gửi internal token tới mobile.

Không có artifact ban đầu: readiness trả 503 đến khi tải được snapshot hợp lệ. Volume giữ cache qua lần restart; cấu hình đồng bộ cho biết cache đã được cập nhật hay đang lỗi. `docker compose ... down` giữ volume; không dùng `down -v` nếu muốn giữ cache.

## Health, giới hạn và kiểm tra

- `GET /health/live`: liveness, không có secret/corpus.
- `GET /health` cần `X-Internal-Token`: status, corpus_version, document_count, prompt_version, mode thực tế của adapter, provider/model và snapshot_sync (status/last_success_at).
- `generation_configured=grounded` nhưng `mode=extractive`: adapter không khởi tạo được, cần kiểm cấu hình. `mode=grounded` chưa chứng minh lượt trả lời dùng model; xem `generation_mode` của chính response.
- Node truyền `X-Trace-Id` sang AI; AI giữ UUID hợp lệ hoặc sinh mới, trả no-store. Không trả key hoặc thông báo raw của provider.
- JSON câu hỏi tối đa 64 KiB trước parse; mỗi message tối đa 2.000 ký tự và lịch sử tối đa 4 câu. Snapshot tải tối đa 16 MiB; JSON provider tối đa 256 KiB. Không gửi bài có evidence vượt 48.000 ký tự sang model; dùng nội dung trích xuất thay vì cắt điều kiện.
- Văn bản và phân loại ảnh dùng chung 1 slot provider/tiến trình, không xếp hàng vô hạn. Ảnh vẫn giới hạn 5 MiB/16 MP, bỏ metadata, thu cạnh dài tối đa 1.024 px, xử lý trong RAM. Model ảnh chỉ chọn chủ đề; hướng dẫn/citation lấy từ corpus.
- `AI_SNAPSHOT_POLL_SECONDS`: 1–300, mặc định 30. `AI_MAX_REVIEW_DAYS`: 1–365, mặc định 180. Các biến còn lại ở `.env.example`; FastAPI native đọc môi trường tiến trình, không tự nạp `.env`. Docker Compose đọc env file.

```powershell
ai/.venv/Scripts/python.exe -m pytest ai/tests -q
ai/.venv/Scripts/python.exe ai/evaluation/run.py
ai/.venv/Scripts/python.exe ai/tools/smoke.py
cd backend
$env:TEST_DATABASE_URL='<URL database thử>'
$env:FIRSTAID_PYTHON=(Resolve-Path ../ai/.venv/Scripts/python.exe).Path
npm.cmd run test:system
```

Benchmark 120 câu là hồi quy do nhóm biên soạn, không phải chứng nhận độ chính xác y khoa. Dùng riêng DB/schema test cho ca có publish/unpublish.
