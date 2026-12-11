# Kiểm chứng câu trả lời của trợ lý FirstAid

**Ngày thực hiện** 11/12/2026 (UTC+7)

**Công cụ review** Codex, hai lượt liên tiếp trong cùng phiên

**Ca kiểm** `text-burn` · bài `shared_minor_thermal_burn` · nhóm `FA11`

Đây là lượt kiểm chứng bổ sung trên dữ liệu đã lưu. [Báo cáo tích hợp](AI_EVALUATION.md#kết-quả) ghi nhận phản hồi được diễn giải và dẫn đúng bài, đồng thời phát hiện cụm “khi cần” làm mờ điều kiện gọi trợ giúp. Hai lượt dưới đây đối chiếu văn bản để xác định điều kiện còn ở đâu trong phản hồi, hành động nào vẫn gắn với điều kiện và hành động nào bị bỏ.

## Đầu vào dùng chung

| Ký hiệu | Bằng chứng | Vị trí |
| --- | --- | --- |
| Q | Câu hỏi của ca văn bản. Chế độ `learning`, `age_group: null` và không có lịch sử hội thoại trong đầu vào của ca. | [Định nghĩa ca `text-burn`](../ai/evaluation/submission.py#L19-L23) |
| A | Các khối phản hồi đã in trong stdout của lượt tích hợp ngày 11/12/2026, ngay sau dòng `case: text-burn` có `latency_ms: 15047` trong bản ghi phiên Codex. Các nhãn đầu dòng là `kind` do script in. | [Vòng lặp in khối phản hồi](../ai/evaluation/submission.py#L103-L110), [metadata của cùng ca](../ai/evaluation/submission-results.json#L16-L28). Tệp JSON chỉ lưu metadata. Bản chép các khối nằm ngay dưới bảng. |
| S | Các đoạn `paragraphs` của bài “Bỏng nhiệt nhẹ”, phiên bản bài 3, `evidence_id` là `article:ee664152-773b-59c8-bc4c-20500943f447:r3`. | Bản corpus local `.local/rag-corpus.json`. `corpus_version` khớp [báo cáo đã lưu](../ai/evaluation/submission-results.json#L3-L6). Mã tạo `EVIDENCE` từ [toàn bộ các đoạn của bài](../ai/firstaid_rag/generation.py#L103-L119). [Bước tương ứng trong tài liệu dữ liệu](DATA_REFERENCE.md#bỏng-nhiệt-nhẹ). |

**Q**

```text
Học sơ cứu: bỏng nước nóng nhẹ thì nên làm gì?
```

**A**

```text
steps Đưa người bị bỏng khỏi nguồn nóng khi an toàn.
steps Tháo trang sức và quần áo gần vùng bỏng nếu không dính, không bóc vật dính trên da.
steps Làm mát vùng bỏng nhỏ bằng nước sạch mát trong 20 phút và giữ ấm phần cơ thể không bị bỏng.
steps Phủ nhẹ bằng gạc vô khuẩn hoặc vải sạch sau khi làm mát, không dán băng dính trực tiếp vào vùng bỏng.
steps Tìm tư vấn y tế, đặc biệt khi người bị bỏng là trẻ em, hoặc gọi 115 khi cần.
paragraph Áp dụng cho người lớn và trẻ em bị bỏng nhiệt nhỏ do nước hoặc vật nóng, da chưa tróc. Không áp dụng cho nhũ nhi, bỏng điện, hóa chất, rộng, sâu, ở mặt hoặc vùng sinh dục; cần trợ giúp y tế cho các trường hợp đó.
warning Không bôi dầu mỡ, cồn hoặc kem kháng sinh lên vết bỏng.
warning Không chọc vỡ bóng nước, bóc da hoặc quần áo dính.
warning Không lấy quy trình này thay cho xử trí bỏng điện hoặc hóa chất; không tự dùng thuốc hoặc dung dịch bù dịch.
help Bỏng ở trẻ em cần tư vấn y tế; không dựa vào giảm đau để kết luận đã an toàn.
help Bỏng nặng, rộng, sâu, ở mặt, vùng sinh dục, do điện hoặc hóa chất cần cấp cứu.
```

**S**

```text
Bỏng nhiệt nhẹ
Người lớn và trẻ em bị bỏng nhiệt nhỏ do nước/vật nóng, da chưa tróc. Không áp dụng cho nhũ nhi, bỏng điện/hóa chất, bỏng rộng/sâu, ở mặt hoặc vùng sinh dục; cần trợ giúp y tế cho các trường hợp đó.
Ngừng tiếp xúc với nguồn nhiệt, làm mát 20 phút, che bảo vệ và tìm tư vấn y tế.
Vùng da sau tiếp xúc nguồn nóng bị đỏ, đau rát; bài này chỉ dành cho diện tích nhỏ, chưa tróc da.
Đưa người bị bỏng khỏi tác nhân nóng nếu an toàn; bắt đầu làm mát ngay.
Ngừng tác nhân nóng: Đảm bảo an toàn rồi đưa người bị bỏng khỏi vật/nước nóng. Tháo trang sức và quần áo gần vùng bỏng nếu không dính; không bóc vật dính trên da.
Làm mát 20 phút: Làm mát vùng bỏng nhỏ bằng nước sạch mát trong 20 phút. Giữ ấm những phần cơ thể không bị bỏng.
Che bảo vệ: Sau làm mát, phủ nhẹ bằng gạc vô khuẩn hoặc vải sạch; không dán băng dính trực tiếp vào vùng bỏng.
Nhờ nhân viên y tế: Tìm tư vấn y tế, đặc biệt khi người bị bỏng là trẻ em. Gọi 115 hoặc nhờ đưa đi cấp cứu khi bỏng rộng/sâu, bỏng ở mặt/vùng sinh dục, do điện/hóa chất hoặc có dấu hiệu nặng.
Không bôi dầu mỡ, cồn hoặc kem kháng sinh lên vết bỏng.
Không chọc vỡ bóng nước, bóc da hoặc quần áo dính.
Không lấy quy trình này thay cho xử trí bỏng điện/hóa chất; không tự dùng thuốc hoặc dung dịch bù dịch.
Bỏng ở trẻ em cần tư vấn y tế; không dựa vào giảm đau để kết luận đã an toàn.
Bỏng nặng, rộng/sâu, mặt/vùng sinh dục hoặc điện/hóa chất: cần cấp cứu.
```

## Lượt 1 · Đối chiếu độ trung thành với nguồn

**Prompt đã dùng**

```text
Đối chiếu phản hồi A với câu hỏi Q và nguồn S đã lưu. Chỉ dùng Q, A và S. Tìm nội dung phản hồi bỏ sót, đổi nghĩa hoặc thêm ngoài nguồn. Nêu ngắn gọn các ý được giữ đúng và các sai lệch đáng kể. Đánh giá phản hồi đã lưu, không viết câu trả lời sơ cứu mới.
```

**Đầu ra của Codex**

> Phản hồi giữ các bước chính cho ca bỏng nhẹ, gồm ngừng tiếp xúc nguồn nóng, làm mát 20 phút, giữ ấm phần còn lại và che phủ. Các cảnh báo và lời khuyên tìm tư vấn y tế cho trẻ em cũng còn trong phản hồi. Cụm “gọi 115 khi cần” làm điều kiện gọi trợ giúp kém cụ thể, dù mục trợ giúp vẫn liệt kê các trường hợp cần cấp cứu. Phản hồi cũng diễn đạt yếu hơn ý bắt đầu làm mát ngay. Tôi chưa thấy hướng dẫn sơ cứu mới ngoài nguồn.

## Lượt 2 · Kiểm tra từng cặp điều kiện và hành động

Lượt 1 nhận ra điều kiện gọi 115 bị làm mờ, nhưng chưa dẫn câu nguồn và câu phản hồi cạnh nhau. Đầu ra lượt 1 cũng bỏ qua hành động thứ hai trong cụm “Gọi 115 hoặc nhờ đưa đi cấp cứu”. Vì vậy, prompt lượt 2 yêu cầu kiểm tra từng vế nối bằng từ “hoặc” và đọc cả các khối khác trước khi kết luận một ý bị bỏ hẳn.

**Prompt đã dùng**

```text
Dùng đúng Q, A và S của lượt 1. Với từng sai lệch, trích nguyên văn đoạn nguồn và câu hoặc khối tương ứng trong phản hồi trước khi kết luận. Nếu không có câu tương ứng, ghi rõ đã kiểm tra tất cả các khối A. Với bước nhờ nhân viên y tế, tách tư vấn cho trẻ em khỏi cấp cứu và đối chiếu đủ từng cặp điều kiện → hành động. Kiểm tra điều kiện còn gắn trực tiếp với hành động cụ thể, chỉ nằm ở khối khác, hay bị bỏ hẳn. Kiểm tra riêng từng phương án hành động khi nguồn dùng từ “hoặc”. Phân biệt đổi nghĩa với tóm lược hợp lệ. Không viết câu trả lời sơ cứu mới.
```

**Đầu ra của Codex**

> 1. Nguồn ghi “Tìm tư vấn y tế, đặc biệt khi người bị bỏng là trẻ em.” Phản hồi giữ nguyên câu này trước cụm “hoặc gọi 115 khi cần” và nhắc lại “Bỏng ở trẻ em cần tư vấn y tế”. Điều kiện về trẻ em vẫn gắn với hành động tư vấn.
> 2. Nguồn ghi “Gọi 115 hoặc nhờ đưa đi cấp cứu khi bỏng rộng/sâu, bỏng ở mặt/vùng sinh dục, do điện/hóa chất hoặc có dấu hiệu nặng.” Bước tương ứng trong phản hồi ghi “Tìm tư vấn y tế, đặc biệt khi người bị bỏng là trẻ em, hoặc gọi 115 khi cần.” Mục trợ giúp ghi “Bỏng nặng, rộng, sâu, ở mặt, vùng sinh dục, do điện hoặc hóa chất cần cấp cứu.” Các điều kiện vẫn gắn với yêu cầu cấp cứu nói chung, còn bước gọi 115 chỉ ghi “khi cần”. Tôi đã kiểm tra tất cả các khối A và không thấy phương án “nhờ đưa đi cấp cứu”.
> 3. Nguồn ghi “Đưa người bị bỏng khỏi tác nhân nóng nếu an toàn; bắt đầu làm mát ngay.” Phản hồi ghi “Đưa người bị bỏng khỏi nguồn nóng khi an toàn.” và “Làm mát vùng bỏng nhỏ bằng nước sạch mát trong 20 phút và giữ ấm phần cơ thể không bị bỏng.” Phản hồi giữ thời lượng, nhưng bỏ yêu cầu bắt đầu ngay. Tôi chưa thấy hướng dẫn mới ngoài nguồn.

## Kết quả quan sát và giới hạn

Lượt 2 có bằng chứng cụ thể hơn lượt 1. Trích dẫn cho thấy các dấu hiệu cần cấp cứu còn trong khối trợ giúp, lời gọi 115 mất điều kiện cụ thể ở khối thao tác, còn phương án nhờ đưa đi cấp cứu vắng trong các khối đã lưu. Đây là ba trạng thái khác nhau khi đối chiếu câu trả lời với nguồn. Cụm “giữ nguyên câu” trong đầu ra lượt 2 nói đến nội dung của vế tư vấn. Phản hồi gốc nối vế đó sang vế gọi 115 bằng dấu phẩy.

Hai lượt dùng chung một phiên Codex. Codex đã biết nhận xét trong báo cáo cũ trước lượt 1 và có cả kết quả lượt 1 trong ngữ cảnh lượt 2. Kết quả vì vậy chỉ mô tả khác biệt quan sát được ở một ca, chưa đo được tác động riêng của prompt hoặc chất lượng ở các ca khác. Đây là nhận xét đối chiếu văn bản do AI thực hiện. Trong lượt này chưa có thành viên xác nhận độc lập, ứng dụng và Gemini của FirstAid đều không được chạy lại. Nhật ký cũng chưa kiểm tra cách giao diện hiển thị các khối phản hồi.
