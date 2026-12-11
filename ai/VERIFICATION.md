# Kiểm chứng triển khai AI — 29/11/2026

Kết quả ngày 11/12/2026 được ghi riêng trong [minh chứng đánh giá đồ án](../docs/AI_EVALUATION.md). Báo cáo mới có lượt gọi Gemini thật qua gateway và các ca chưa đạt.

- 98 test AI qua: policy, retrieval, hội thoại, prompt/schema, adapter Gemini/Ollama, JSON giới hạn, multipart, provider slot, snapshot/ETag và phục hồi đồng bộ, cấu hình khóa và cloud smoke; thêm bộ ca sự cố chung Node/Python và kiểm trang citation/độ trễ riêng văn bản/ảnh.
- Bộ hồi quy tự biên soạn 120 câu: 40/40 tune và 80/80 test đúng trạng thái/bài mong đợi; 60 phản hồi answered có citation hợp lệ theo artifact. Đây không phải tập đánh giá độc lập hoặc chứng nhận lâm sàng.
- Backend Node: 12 unit và 26 integration qua, gồm việc chặn citation dùng trang ngoài phạm vi tham chiếu của bài. System test Node → FastAPI thật qua, gồm cập nhật corpus khi publish/unpublish và multipart ảnh. Android mới nhất: 2 integration qua, nối API thật và dọn bản cache ảnh native.
- FastAPI HTTP smoke riêng: 6 ca qua, gồm answered, làm rõ, chuyển hướng sự cố, ngoài phạm vi và thiếu bằng chứng.
- Docker image `firstaid-ai:local` build thành công; Compose được kiểm cấu hình. Container thử chạy bằng UID 10001, root filesystem chỉ đọc, tự lấy snapshot 24 bài từ Node đang chạy, health ready và truy vấn HTTP answered có citation. Container thử đã được xóa.
- Stack native đã restart với code mới. AI cổng 8001 báo ready, snapshot_sync ready, 24 bài. Qua Node cổng 8080: CPR người lớn, CPR trẻ em, bỏng nhiệt nhẹ trả answered có citation; câu sự cố trả emergency_redirect không có nội dung sinh.
- Chế độ đang chạy là extractive. Chưa kiểm Gemini cloud thật vì môi trường không có API key; test adapter dùng provider giả lập. `cloud_smoke.py` chủ động đánh dấu không đạt nếu văn bản chỉ fallback extractive.
- Workflow CI có benchmark AI, Docker build, Flutter analyze/test/APK debug cùng fixture xuất bản và Admin browser; chưa chạy workflow trên GitHub trong phiên local này.

Hướng dẫn bật Gemini và triển khai: [DEPLOYMENT.md](DEPLOYMENT.md). Báo cáo máy chạy nằm trong `.local/reports/`, không chứa khóa hoặc nội dung người dùng. Cluster PostgreSQL thử cổng 55439 đã dừng; database ứng dụng cổng 55432 giữ nguyên.
