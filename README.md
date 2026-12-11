# FirstAid

FirstAid là ứng dụng học và tra cứu sơ cứu ngoại viện cho cộng đồng. Ứng dụng cung cấp bài hướng dẫn theo từng bước, thư viện ngoại tuyến và phần hỏi đáp tiếng Việt có nguồn. Web Admin giúp nhóm biên tập, kiểm tra và xuất bản nội dung.

Dữ liệu đi kèm gồm **24 bài**, **18 nhóm tình huống** và **17 nguồn tham khảo**. Các bài hướng đến người lớn và trẻ em từ 1 tuổi. Nội dung phục vụ học tập. Khi có tình huống khẩn cấp, hãy liên hệ dịch vụ cấp cứu tại địa phương.

[Demo](#demo) · [Tính năng](#tính-năng) · [Kiến trúc](#kiến-trúc) · [Chạy trên Windows](#phát-triển-local) · [Kiểm thử](#kiểm-thử) · [Tài liệu](#tài-liệu)

## Demo

### Link Video demo

https://drive.google.com/drive/folders/1tQxeLRUKMXTQzx-GHKtFqzbqF5Ny4oNM?usp=sharing

### Ảnh ứng dụng mobile

| Trang chủ | Danh sách bài hướng dẫn | Bài hướng dẫn | Hỏi đáp |
| --- | --- | --- |--- |
| ![Trang chủ FirstAid trên Android](docs/demo/mobile-home.png) | ![Danh sách các bài hướng dẫn](docs/demo/mobile-list.png)| ![Các bước trong bài hướng dẫn sơ cứu](docs/demo/mobile-lesson.png) | ![Hỏi đáp FirstAid với nguồn tham khảo](docs/demo/mobile-chat.png) |


### Ảnh web Admin

| Đăng nhập | Nhật ký quản trị |
| --- | --- |
| ![Đăng nhập](docs/demo/admin-login.png) | ![Nhật ký quản trị](docs/demo/admin-log.png) |

| Danh sách bài sơ cứu | Biên tập bài và ảnh hướng dẫn |
| --- | --- |
| ![Danh sách bài sơ cứu trong Admin](docs/demo/admin-articles.png) | ![Biên tập bước và xem trước bài trong Admin](docs/demo/admin-editor.png) |

| Xuất bản | Gỡ xuất bản |
| --- | --- |
| ![Xuất bản](docs/demo/admin-publish.png) | ![Gỡ xuất bản](docs/demo/admin-unpublish.png) |



## Tính năng

| Thành phần | Chức năng |
| --- | --- |
| **Mobile** | Tra cứu nhanh, tìm bài và lọc theo đối tượng. Đọc từng bước hoặc toàn bài mà không cần đăng nhập. Bài, nguồn và hình đi kèm đọc được ngoại tuyến. |
| **Web Admin** | Quản lý danh mục, bài và nguồn. Lưu nháp, xuất bản và gỡ bài. Tải ảnh theo bước, chọn bố cục và tái sử dụng ảnh từ thư viện. |
| **Hỏi đáp** | Hỏi bằng văn bản hoặc ảnh học liệu. Văn bản hỗ trợ câu hỏi nối tiếp và hiển thị nguồn tham khảo. Gemini cần được bật để diễn giải câu trả lời và nhận diện chủ đề từ ảnh. |

## Kiến trúc

| Thư mục | Công nghệ và vai trò |
| --- | --- |
| [`mobile/`](mobile/README.md) | Flutter, BLoC và SQLite. Hiển thị bài học, lưu bản nội dung trên thiết bị và gọi API hỏi đáp. |
| [`admin/`](admin/README.md) | React, TypeScript và Vite. Cung cấp trình biên tập và công cụ quản trị nội dung. |
| [`backend/`](backend/README.md) | Node.js, Express và PostgreSQL. Quản lý dữ liệu, phiên Admin, ảnh, bản đồng bộ và kết nối dịch vụ AI. |
| [`ai/`](ai/README.md) | Python, FastAPI, BM25 và Gemini tùy cấu hình. Truy xuất bài đã xuất bản, diễn giải từ bằng chứng và trả trích dẫn. |

**Đồng bộ bài học.** Admin xuất bản bài vào PostgreSQL. Backend cung cấp bản nội dung qua `/api/v1/offline-snapshot`. Mobile tải và kiểm bản mới khi người dùng chọn **Cài đặt → Kiểm tra cập nhật**. Nếu có lỗi, app giữ nội dung đang dùng. Ảnh do Admin tải lên cần kết nối mạng để tải. [Thiết kế dữ liệu](docs/DATABASE_DESIGN.md)

**Hỏi đáp.** Mobile gửi câu hỏi đến Node.js. FastAPI truy xuất bài phù hợp từ kho nội dung đã xuất bản. Backend đối chiếu nguồn và phiên bản bài trước khi trả kết quả. Dịch vụ dùng nội dung trích xuất khi Gemini tắt hoặc bản diễn giải chưa qua kiểm tra. [Kiến trúc chi tiết](docs/ARCHITECTURE.md)

## Phát triển local

### Yêu cầu

- Windows và PowerShell.
- Node.js **22.12 trở lên** và Python **3.11 trở lên**.
- Flutter SDK đáp ứng phiên bản trong [`mobile/pubspec.yaml`](mobile/pubspec.yaml).
- Android Studio có Android SDK và một Android Emulator.
- PostgreSQL **15 trở lên** nếu dùng máy chủ riêng. Launcher có thể chuẩn bị PostgreSQL portable.

### 1. Khởi động dịch vụ

Chạy từ thư mục gốc của dự án.

```powershell
powershell -ExecutionPolicy Bypass -File tools/start-local.ps1
```

Launcher chạy migration và nạp dữ liệu mẫu khi database chưa có bài. Các lần chạy sau giữ nội dung đã sửa. Khi có `backend/.env`, hãy khởi động PostgreSQL theo cấu hình đó trước. Dùng `-PortableDatabase` để dùng database local riêng hoặc `-SkipAi` để chạy chỉ với backend và Admin.

| Dịch vụ | Địa chỉ local |
| --- | --- |
| Web Admin | <http://127.0.0.1:5173> |
| API nội dung | <http://127.0.0.1:8080/api/v1/categories> |
| OpenAPI | <http://127.0.0.1:8080/api/v1/openapi.json> |
| FastAPI nội bộ | `http://127.0.0.1:8001` |

Mở Admin và dùng tài khoản khởi tạo trong `.local/credentials.json`. Nếu đã đổi mật khẩu trong Admin, hãy dùng mật khẩu mới.

### 2. Chạy mobile trên Android Emulator

Mở máy ảo Android. Trong một cửa sổ PowerShell khác, chạy từ thư mục gốc.

```powershell
cd mobile
flutter pub get
flutter devices
```

Thay `ANDROID_DEVICE_ID` bằng ID thiết bị trong danh sách rồi chạy lệnh sau.

```powershell
flutter run -d ANDROID_DEVICE_ID
```

Bản debug dùng `http://10.0.2.2:8080/api/v1` để kết nối từ máy ảo đến backend trên Windows. Nếu Windows báo thiếu quyền tạo liên kết cho plugin, bật **Developer Mode** và chạy lại `flutter pub get`. [Hướng dẫn mobile](mobile/README.md)

### 3. Bật Gemini khi cần demo diễn giải hoặc hỏi bằng ảnh

Chế độ mặc định `extractive` hỗ trợ hỏi đáp văn bản từ tài liệu và chạy được khi chưa có API key. Để dùng Gemini, lưu khóa ở `.local/gemini-key.txt`, đặt chế độ `grounded` và model được cấp quyền trong `.local/generation.json`, rồi khởi động lại dịch vụ local. Giữ khóa và cấu hình cá nhân ngoài Git. [Cấu hình và kiểm tra Gemini](ai/DEPLOYMENT.md#bật-gemini)

### Dừng dịch vụ

Chạy từ thư mục gốc. Lệnh giữ lại dữ liệu PostgreSQL cho lần chạy tiếp theo.

```powershell
powershell -ExecutionPolicy Bypass -File tools/start-local.ps1 -Stop
```

## Kiểm thử

| Thành phần | Chạy từ | Lệnh |
| --- | --- | --- |
| Mobile | `mobile/` | `flutter analyze` và `flutter test` |
| Admin | `admin/` | `npm.cmd test` và `npm.cmd run build` |
| Backend | `backend/` | `npm.cmd test` |
| AI | Thư mục gốc | `ai/.venv/Scripts/python.exe -m pytest ai/tests -q` |
| Dữ liệu đóng gói | Thư mục gốc | `python tools/build_app_data.py --check` |

Để kiểm xuyên suốt, mở bài ngoại tuyến, xuất bản một bài trong Admin rồi đồng bộ trên mobile. Gửi một câu hỏi văn bản và mở nguồn tham khảo trong phản hồi. Các ca tích hợp PostgreSQL dùng database thử riêng. [Kịch bản và kết quả kiểm thử hệ thống](backend/VERIFICATION.md)

## Tài liệu

| Chủ đề | Tài liệu |
| --- | --- |
| Phạm vi và nghiệm thu | [PRD](docs/PRD.md) · [Đặc tả hệ thống](docs/baseline-v2/01_SYSTEM_SPEC.md) · [Tiêu chí nghiệm thu](docs/baseline-v2/08_ACCEPTANCE_AND_PLAN.md) |
| Dữ liệu và nguồn | [Dữ liệu tham chiếu](docs/DATA_REFERENCE.md) · [Thiết kế dữ liệu](docs/DATABASE_DESIGN.md) |
| Đánh giá AI | [Minh chứng, kết quả Gemini và cách tái hiện](docs/AI_EVALUATION.md) |
| API và vận hành | [Hợp đồng API](docs/baseline-v2/06_SHARED_CONTRACTS.md) · [Vận hành backend](backend/OPERATIONS.md) · [Bàn giao backend](docs/BACKEND_HANDOFF.md) |
| Phát triển theo thành phần | [Mobile](mobile/README.md) · [Admin](admin/README.md) · [Backend](backend/README.md) · [AI](ai/README.md) |
| Đóng góp | [Quy ước nhánh, commit và kiểm thử](CONTRIBUTING.md) |
