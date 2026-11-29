# Kết quả kiểm chứng local — 29/11/2026

Môi trường: Windows, Node 24.13.0, PostgreSQL 17.11, Python 3.12, Flutter 3.47.1 / Dart 3.13.1. Các kiểm thử ghi/xóa dữ liệu dùng schema/database riêng; đã dọn dữ liệu thử và dừng cluster thử cổng 55439.

| Nhóm | Kết quả |
| --- | --- |
| Node unit | 12/12 qua, gồm chính sách sự cố dùng chung với FastAPI, tìm kiếm catalogue và diagnostics AI |
| Node integration trên PostgreSQL thật | 26/26 qua sau tích hợp remote |
| Node → FastAPI qua HTTP thật | Qua: citation, stale evidence, publish/unpublish, ETag/corpus refresh, multipart ảnh |
| Media lifecycle HTTP | Qua trong system test; có xuất snapshot cho Flutter |
| Python AI | 98/98 qua; thêm hợp đồng chính sách chung và kiểm citation/phân loại độ trễ của công cụ cloud |
| Công cụ local | 2 ca không cần DB qua; 4 ca cần DB/HTTP riêng bỏ qua ở lượt pytest chung. Media lifecycle đã chạy trong system test; backup/restore và import DB giữ kết quả lần kiểm riêng trước đó |
| Backup/restore | Qua với DB thử và DB local dùng mật khẩu; đối chiếu hash từng bảng, media nhị phân, timezone; chặn ghi đè và dump hỏng |
| React Admin | 23/23 unit và production build qua ở lượt trước; 7/7 Playwright browser qua ở lượt rà soát này |
| Flutter unit/widget | 53/53 qua, gồm publication sync bằng snapshot xuất từ backend thử; analyze không có lỗi. Màn nguồn AI cũng được kiểm lại sau bổ sung năm xuất bản |
| Android integration | 2/2 qua trên Pixel_10 API 37 sau thay đổi mới: snapshot/304/SQLite/chat/API thật và xóa bản cache ảnh native; APK debug build qua |
| OpenAPI | Đặc tả 3.1 được validator xác nhận hợp lệ; endpoint phục vụ được |
| Launcher | Khởi động đủ PostgreSQL, Node, FastAPI, Admin; seed giữ dữ liệu, login/logout, CSRF, snapshot/304 qua |
| CI | Bổ sung Flutter analyze/test/APK debug, fixture xuất bản thật, kiểm dữ liệu/tài liệu và Admin browser; chưa chạy workflow trên GitHub Actions |

Android build có cảnh báo cache Kotlin do thư mục project và package cache ở hai ổ đĩa; compiler fallback và build/test hoàn tất. Không giữ các thay đổi cấu hình/registrant do Flutter tự sinh. Emulator thử đã tắt.

Chưa đánh giá Gemini thật vì môi trường không có `GEMINI_API_KEY` hoặc file khóa local. Test retrieval/chính sách local và stub không thay thế đánh giá chất lượng provider thật.

Lệnh tái hiện, quyền DB cần thiết và API mới: [OPERATIONS.md](OPERATIONS.md). Để chạy đủ ca Flutter publication sync, đặt `FIRSTAID_TEST_SNAPSHOTS` thành đường dẫn tuyệt đối tới một file test, chạy `npm run test:system`, rồi giữ cùng biến đó khi chạy `flutter test` từ mobile. Snapshot test được tạo trong server/database cô lập, không cần ghi dữ liệu vào backend người dùng.

## Đối chiếu toàn dự án

Đã rà tài liệu tại root, `docs/`, `docs/baseline-v2/`, backend, AI, Admin, mobile và artwork; đối chiếu với route/service, model, renderer, snapshot, corpus, launcher và bộ kiểm. Công cụ `python tools/check_project_docs.py` kiểm liên kết file trong 31 tài liệu Markdown. Các kiểm không xác nhận giấy phép hay chất lượng y khoa của nguồn bên ngoài.

| Điểm lệch hoặc thiếu | Xử lý |
| --- | --- |
| Đặc tả cũ ẩn citation, code đã có nút xem nguồn | Thống nhất PRD, brief, frontend guide, contract, AI guide và tài liệu dữ liệu: nguồn AI nằm ở màn riêng, kiểm lại revision trước khi mở; bổ sung năm xuất bản trong UI |
| Tài liệu chỉ nói ba menu Admin, chưa có công cụ dọn media | Mô tả đủ thư viện ảnh, audit, trạng thái, mật khẩu và xóa ảnh chưa được cả DRAFT lẫn PUBLISHED tham chiếu |
| Node bỏ qua sự cố nếu có thêm lời mở đầu học tập, khác FastAPI | Tách emergency-policy, thống nhất chuẩn hóa tiếng Việt/câu không dấu và bộ 23 ca dùng chung; giữ chuyển hướng khi AI không được cấu hình |
| Picker mobile để lại bản ảnh trong cache | Đọc/kiểm ảnh vào RAM rồi dọn đúng file thuộc vùng tạm app; giữ ảnh gốc, dọn cả lỗi decode/quá cỡ; bỏ kết quả picker Android từ phiên đã gián đoạn |
| Ghi chú FA14/FA16 vẫn nói chỉ người lớn trong khi bài là ALL | Sửa mô tả/coverage theo phạm vi và nguồn đã gắn sẵn; sinh lại snapshot và DATA_REFERENCE. Không đổi các hướng dẫn y khoa hoặc tự đặt lại ngày kiểm |
| Cloud smoke gộp thời gian ảnh, văn bản và chuyển hướng local | Tách p50/p95 theo loại, số mẫu và corpus/data version; kiểm trang citation nằm trong tham chiếu bài, chặn ID trùng. Chỉ kiểm bằng provider giả lập ở máy này |
| CI chưa kiểm mobile, publication sync bị skip mặc định | Chuyển fixture backend thật sang Flutter, thêm analyze/test/build Android; thêm kiểm dữ liệu sinh và file link, chạy browser Admin |
| Báo cáo Android còn ghi chưa chạy lại | Cập nhật kết quả Android mới và hướng dẫn ký/build release trong mobile README |

Ảnh bài học Admin tải lên vẫn cần mạng khi chưa tải được; contract chủ động chỉ bảo đảm offline cho chữ, nguồn và hình bundled. Không thêm kho ảnh chat hoặc đồng bộ ảnh upload ngoài phạm vi đã đặc tả. Các SQL trong `docs/database` là thiết kế tham chiếu; migration backend và bộ lưu SQLite thực tế được mô tả đúng trong DATABASE_DESIGN.

## Phần còn cần nghiệm thu ngoài môi trường này

| Nội dung | Cần có để hoàn tất |
| --- | --- |
| EDU-T08, T10–T12 với Gemini thật | API key/model được cấp quyền ở server; chạy cloud smoke và bộ ảnh, bổ sung tập câu hỏi/ảnh độc lập, kiểm chất lượng bằng chứng và ghi phần cứng/model. Không coi 120 câu hồi quy là đánh giá độc lập |
| EDU-T16 bản release | Khóa ký riêng của máy phát hành, URL API HTTPS thực tế và thiết bị đích; build/kiểm chữ ký rồi kiểm cài mới/cập nhật/offline/API trên thiết bị đó |
| Triển khai và backup vận hành | Máy chủ/domain/chứng thư, reverse proxy, nơi lưu backup và lịch chạy theo hạ tầng nhóm chọn |
| Quyền nguồn và nội dung dùng thật | Xác nhận quyền chuyển thể/trích dẫn khi phân phối; giữ giới hạn kiểm biên soạn đồ án, không gán thẩm định chuyên gia không có thật |
| iOS và GitHub Actions | Chạy build/test trên macOS/Xcode nếu phát hành iOS; chạy workflow trên GitHub để xác nhận môi trường runner |

Các mục trên chưa được đánh dấu hoàn thành. Không có khóa Gemini, domain HTTPS, khóa ký phát hành hoặc thiết bị vật lý được cung cấp trong lượt rà soát này. Code, cấu hình mẫu, lệnh chạy và kiểm tự động cho các phần độc lập đã được bổ sung; dữ liệu backend mà Admin chỉnh được giữ nguyên.
