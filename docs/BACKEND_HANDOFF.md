# Bàn giao backend FirstAid

Backend hiện dùng Node.js + Express và PostgreSQL. Mã Java/Maven trong backend đã được loại bỏ. API `/api/v1`, UUID, session/CSRF, revision và logic nội dung giữ tương thích với mobile và Admin.

| Hạng mục | Trạng thái triển khai |
| --- | --- |
| CRUD danh mục, nguồn, bài và nested steps/references | Transaction, validation, kiểm revision và rollback |
| Publish/unpublish | Kiểm nguồn, phạm vi, trạng thái xác nhận; sửa bài public đưa về DRAFT |
| Snapshot v1/v2 | ETag riêng, 304 rỗng, đọc nhất quán; v1 giữ facilities: [] |
| Gateway văn bản/ảnh | Multipart, giới hạn ảnh, timeout, rate limit, kiểm citation/revision/đối tượng |
| Migration | Giữ V1–V3, adopt Flyway có kiểm checksum; V4 session, V5 vận hành |
| Đổi/reset mật khẩu | API + CLI, thu hồi mọi phiên, audit |
| Thư viện media | API liệt kê/tái sử dụng/xóa ảnh chưa dùng, bảo vệ tham chiếu cả DRAFT |
| Audit và vận hành | Nhật ký Admin, health/readiness, diagnostics AI, log JSON/trace ID |
| Backup/restore | Cấu hình DB linh hoạt, dump nhất quán, đối chiếu hash từng bảng/media, chỉ restore DB mới |
| Launcher Windows | PostgreSQL + Node + FastAPI + Admin, seed bảo toàn nội dung đã chỉnh |
| CI | Node unit/integration, FastAPI thật qua HTTP, Python, backup/restore, Admin test/build/browser, Flutter analyze/test/APK debug với fixture xuất bản thật |

Hướng dẫn cấu hình: [README backend](../backend/README.md). Endpoint, mật khẩu, media, audit, backup và lệnh test: [OPERATIONS.md](../backend/OPERATIONS.md). Đặc tả máy đọc được: `GET /api/v1/openapi.json`; hợp đồng nghiệp vụ: [06](baseline-v2/06_SHARED_CONTRACTS.md).

Kiểm thử xuyên dịch vụ dùng DB/schema riêng, khởi động FastAPI thật, kiểm chatbot có citation, stale evidence, thay đổi ETag/corpus khi publish/unpublish và multipart ảnh. Kiểm media lifecycle chạy qua HTTP với backend test; không dùng database người dùng để chạy những ca có ghi/xóa dữ liệu.

Các bước cần môi trường thực tế trước phát hành: nghiệm thu APK ký riêng trên thiết bị đích; đánh giá Gemini văn bản/ảnh bằng khóa và model hợp lệ theo [hướng dẫn AI](../ai/GROUNDED_GENERATION.md); đối chiếu nguồn/quyền sử dụng hình và nội dung; chọn máy chủ, HTTPS và nơi lưu backup. Kết quả Android emulator và giới hạn kiểm thử nằm trong [VERIFICATION](../backend/VERIFICATION.md). Không coi kết quả test local là chứng nhận chất lượng câu trả lời Gemini hoặc nghiệm thu trên mọi thiết bị.
