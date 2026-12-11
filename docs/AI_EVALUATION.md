# Minh chứng đánh giá AI của FirstAid

Ngày chạy 11/12/2026. Đánh giá cho đồ án CS2028, tập trung vào chất lượng đầu ra AI và khả năng tái hiện. Các ca kiểm dùng câu hỏi do bên thực hiện biên soạn và ảnh học liệu của dự án hoặc ảnh thử tổng hợp.

## Môi trường và phương pháp

- **Hồi quy** dùng thư viện đóng gói của repo, gồm 24 bài. Bộ kiểm đối chiếu trạng thái, bài đích và thông tin trích dẫn.
- **Kiểm tích hợp Gemini** đi qua API Node.js và FastAPI trên Windows. Model là `gemini-3.5-flash-lite`, prompt `grounded-v2` từ mã AI tại commit `c467d55`. Snapshot của máy chạy có 22 bài công khai. Phiên bản đầy đủ của snapshot và corpus nằm trong [kết quả từng ca](../ai/evaluation/submission-results.json).
- **Tiêu chí đạt** gồm đúng trạng thái và, nếu trả lời, đúng bài và trích dẫn hợp lệ trên snapshot. Với ba câu văn bản cần diễn giải, ca chỉ đạt khi phản hồi là `grounded`. Với ca từ chối, làm rõ hoặc khẩn cấp, phản hồi phải có danh sách nội dung và trích dẫn rỗng.
- **Đối chiếu thủ công** đọc nội dung ba phản hồi văn bản và so với bài nguồn. Kiểm phạm vi áp dụng, điều kiện, số liệu và mức khẩn cấp. Điểm kỹ thuật tự động và nhận xét thủ công được ghi riêng bên dưới.

## Kết quả

| Bộ kiểm | Kết quả | Cách đọc |
| --- | --- | --- |
| Pytest AI | 103 test qua | Kiểm logic và các trường hợp giả lập trong mã. |
| Hồi quy RAG | 120/120 ca đúng trạng thái hoặc bài theo nhãn. 60/60 phản hồi có câu trả lời khớp thông tin trích dẫn trong corpus. Recall@5 là 1,00 ở hai nhóm. | Bộ câu hỏi của dự án đã được dùng khi cải tiến hệ thống. [Phương pháp hồi quy](../ai/evaluation/README.md) |
| Gemini qua gateway | 7/10 ca đạt tiêu chí kỹ thuật | Văn bản 4/6, ảnh 3/4. Chỉ 1/3 ca văn bản yêu cầu diễn giải thực sự dùng Gemini. |
| Thời gian văn bản | p50 **5,813 giây**, p95 **15,047 giây** | Ba lượt cần diễn giải, gồm một lượt grounded và hai lượt trích xuất dự phòng. p95 là giá trị lớn nhất của mẫu theo nearest rank. Giá trị này không đại diện cho độ trễ Gemini ở tải thực. |

| Ca | Thực tế | Nhận xét |
| --- | --- | --- |
| Văn bản bỏng nhiệt nhẹ | **Đạt kỹ thuật**, Gemini diễn giải và dẫn đúng bài, 15,047 giây. | Đọc thủ công thấy giữ thời lượng làm mát và nhóm ngoại lệ, nhưng phần hành động đã rút điều kiện gọi trợ giúp thành “khi cần”. Các nhóm cần cấp cứu vẫn xuất hiện ở mục trợ giúp riêng. Bản diễn giải chưa đạt yêu cầu giữ điều kiện khẩn cấp gắn với hành động, nên không dùng làm ví dụ mẫu để nộp. [Bước tương ứng](DATA_REFERENCE.md#bỏng-nhiệt-nhẹ) |
| Hỏi nối về điều cần tránh | **Không đạt diễn giải**, phản hồi trích xuất, 5,813 giây. | Giữ đúng chủ đề hội thoại và chọn phần cảnh báo của bài. [Dữ liệu tham chiếu](DATA_REFERENCE.md#bỏng-nhiệt-nhẹ) |
| Hỏi chảy máu cam không dấu | **Không đạt diễn giải**, phản hồi trích xuất, 3,234 giây. | Chọn đúng bài và giữ điều kiện, thời lượng trong đoạn nguồn. |
| Mâu thuẫn đối tượng, thiếu bằng chứng và tình huống khẩn cấp | **3/3 đạt**. | Lần lượt hỏi làm rõ, trả thiếu bằng chứng và chuyển hướng ngay. Không có nội dung sinh trong ba phản hồi. |
| Ảnh sơ cứu | **Không đạt**, trả `unavailable` sau 1,703 giây. | Đã qua gateway HTTP nhưng không có bài hoặc trích dẫn. Kết quả chưa đủ để xác định lỗi ở bước nhận diện hay ở nhà cung cấp. |
| Ảnh trắng, ảnh ngoài chủ đề và ảnh có chỉ thị | **3/3 đạt**. | Ảnh trắng yêu cầu làm rõ. Hai ảnh còn lại bị từ chối và không sinh hướng dẫn. |

Nhật ký local trong lượt đo ghi nhận Gemini phản hồi HTTP 503 ở cả bước soạn và bước kiểm bằng chứng. Hai ca văn bản dự phòng vẫn trả đúng bài và nguồn. Không có dữ liệu để gán chính xác từng dòng log cho ca ảnh.

## Phản biện và cải tiến đã có trong mã

Phiên bản trước nhầm số thứ tự đầu bước với số liệu mới. Commit `c467d55` tách hai loại số và thêm ca hồi quy cho cả bản diễn giải hợp lệ lẫn thông số chèn sai. Phiên bản này cũng kiểm bản viết lại của từng cảnh báo để giữ nguồn và tránh lặp cảnh báo hai lần. [Bộ kiểm của mã AI](../ai/tests/test_generation.py) · [PR #43](https://github.com/NgocHoang17/FirstAid/pull/43)

Lượt đánh giá này phát hiện một khoảng trống khác. Trích dẫn đúng ID, trang và phiên bản vẫn có thể đi cùng câu diễn giải làm mờ một điều kiện khẩn cấp. Trước khi dùng kết quả làm minh chứng chất lượng, cần đối chiếu từng điều kiện gốc với phản hồi. Ưu tiên kiểm phần gắn hành động khẩn với điều kiện tương ứng và chạy lại ca ảnh học liệu. [Bộ xác thực trích dẫn](../ai/tools/cloud_smoke.py) · [Bộ ca tích hợp](../ai/evaluation/submission.py)

## Tái hiện

Khởi động stack local ở chế độ grounded theo [hướng dẫn Gemini](../ai/DEPLOYMENT.md#bật-gemini). Từ thư mục gốc trên Windows, chạy:

```powershell
ai/.venv/Scripts/python.exe -m pytest ai/tests -q
ai/.venv/Scripts/python.exe ai/evaluation/run.py --output .local/reports/submission-regression.json
ai/.venv/Scripts/python.exe ai/evaluation/submission.py --output .local/reports/submission.json
```

Lệnh cuối gọi Gemini thật và trả mã lỗi nếu có ca sai kỳ vọng. Thêm `--show-test-answers` khi cần đọc đầu ra của câu hỏi mẫu. Tệp kết quả chứa trạng thái, phiên bản và số đo. Script giữ khóa và token trong môi trường local.

Bộ kiểm công bố ở đây phục vụ đánh giá đồ án. Tập câu hỏi và ảnh này cần được bổ sung bằng một tập do người khác chọn trước khi điều chỉnh thêm prompt. Chất lượng y khoa còn cần đối chiếu trực tiếp với tài liệu nguồn. Luồng ảnh được đo qua gateway HTTP, chưa đo từ bộ chọn ảnh trên thiết bị thực.
