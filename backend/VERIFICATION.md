# Kết quả kiểm chứng local — 29/11/2026

Môi trường: Windows, Node 24.13.0, PostgreSQL 17.11, Python 3.12, Flutter 3.47.1 / Dart 3.13.1. Các kiểm thử ghi/xóa dữ liệu dùng schema/database riêng; đã dọn dữ liệu thử và dừng cluster thử cổng 55439.

| Nhóm | Kết quả |
| --- | --- |
| Node unit | 11/11 qua sau tích hợp remote, gồm tìm kiếm catalogue và diagnostics AI |
| Node integration trên PostgreSQL thật | 26/26 qua sau tích hợp remote |
| Node → FastAPI qua HTTP thật | Qua: citation, stale evidence, publish/unpublish, ETag/corpus refresh, multipart ảnh |
| Media lifecycle HTTP | Qua trong system test; có xuất snapshot cho Flutter |
| Python AI + launcher, lượt rà soát bổ sung | 97/97 qua: 96 AI và 1 ca giữ mật khẩu đã đổi khi khởi động lại |
| Backup/restore | Qua với DB thử và DB local dùng mật khẩu; đối chiếu hash từng bảng, media nhị phân, timezone; chặn ghi đè và dump hỏng |
| React Admin | 23/23 test qua; production build qua; Chrome thật kiểm đăng nhập, 4 màn vận hành và đăng xuất |
| Flutter unit/widget | 48 qua, 1 ca publication sync bỏ qua vì lượt này không cấp fixture; analyze không có lỗi |
| Android integration, lượt trước | 1/1 qua trên Pixel_10; chưa chạy lại trên emulator sau thay đổi màn nguồn AI |
| OpenAPI | Đặc tả 3.1 được validator xác nhận hợp lệ; endpoint phục vụ được |
| Launcher | Khởi động đủ PostgreSQL, Node, FastAPI, Admin; seed giữ dữ liệu, login/logout, CSRF, snapshot/304 qua |
| CI | Đã thêm workflow và kiểm cú pháp; chưa chạy trên GitHub Actions |

Android build có cảnh báo cache Kotlin do thư mục project và package cache ở hai ổ đĩa; compiler fallback và build/test hoàn tất. Không giữ các thay đổi cấu hình/registrant do Flutter tự sinh. Emulator thử đã tắt.

Chưa đánh giá Gemini thật vì môi trường không có `GEMINI_API_KEY` hoặc file khóa local. Test retrieval/chính sách local và stub không thay thế đánh giá chất lượng provider thật.

Lệnh tái hiện, quyền DB cần thiết và API mới: [OPERATIONS.md](OPERATIONS.md). Để chạy đủ ca Flutter publication sync, đặt `FIRSTAID_TEST_SNAPSHOTS` thành đường dẫn tuyệt đối tới một file test, chạy `npm run test:system`, rồi giữ cùng biến đó khi chạy `flutter test` từ mobile. Snapshot test được tạo trong server/database cô lập, không cần ghi dữ liệu vào backend người dùng.
