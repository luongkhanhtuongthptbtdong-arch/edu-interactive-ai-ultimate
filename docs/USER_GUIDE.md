# Hướng dẫn sử dụng (Giai đoạn 1–2)

## Giáo viên
1. **Mở ứng dụng** → nếu cần, bấm "Máy chủ: … (thay đổi)" để nhập địa chỉ máy chủ do chủ sở hữu cung cấp → "Lưu & kiểm tra".
2. **Tạo tài khoản giáo viên**: họ tên, email, mật khẩu (≥ 10 ký tự, có chữ và số).
3. **Kích hoạt bản quyền**: nhập mã `EDU-XXXXX-…`. Mã dùng thử có hiệu lực 7 ngày kể từ lúc kích hoạt; mỗi máy chỉ dùng thử một lần.
4. Thanh trên cùng hiển thị gói, số ngày còn lại, trạng thái Trực tuyến/Ngoại tuyến.
5. **Quản lý bản quyền**: xem thời hạn, thời điểm được dùng ngoại tuyến tới, các mã đã kích hoạt; nhập mã mới để gia hạn/nâng cấp; "Xác thực lại" để kiểm tra với máy chủ ngay.
6. Ngoại tuyến: ứng dụng vẫn mở được tới thời điểm "Dùng ngoại tuyến tới" (mặc định 7 ngày từ lần xác thực gần nhất).
7. Đổi máy: liên hệ chủ sở hữu để gỡ máy cũ khỏi mã.
8. Nút mặt trăng/mặt trời: chuyển giao diện tối/sáng.

## Chủ sở hữu (Super Admin)
Đăng nhập bằng tài khoản Super Admin → "Quản lý bản quyền":
- **Mã bản quyền**: "Tạo mã bản quyền" (gói, số lượng, thời hạn, số thiết bị, ghi chú) → **sao chép ngay** danh sách mã (không xem lại được). Bấm vào một dòng để: gia hạn, đổi số thiết bị, tạm khóa/mở khóa, thu hồi, gỡ thiết bị (chuyển máy), chặn thiết bị, xem lịch sử sử dụng. Lọc theo trạng thái/gói, tìm theo đuôi mã, ghi chú, email.
- **Người dùng**: tìm kiếm, khóa/mở khóa tài khoản, xem lịch sử đăng nhập.
- **Nhật ký**: kiểm toán quản trị, đăng nhập, sử dụng.
- **Phiên bản phần mềm**: công bố phiên bản mới (link tải HTTPS, đánh dấu bắt buộc cập nhật). Ứng dụng giáo viên hiển thị thông báo cập nhật ở Trang chủ.
- **Trạng thái máy chủ**: số liệu người dùng/mã/thiết bị, đăng nhập lỗi 24h, độ trễ CSDL, bộ nhớ, uptime.

## Chức năng AI (Giai đoạn 2)
Điều kiện: chủ sở hữu đã nhập API key OpenAI hoặc Gemini trong **Cài đặt AI** (xem `docs/DEPLOYMENT.md` §9) và giáo viên có bản quyền còn hạn. Nếu chưa cấu hình, ứng dụng báo rõ "AI chưa được cấu hình" — không có kết quả giả.

### Soạn bài giảng AI
1. Chọn môn, lớp, bộ sách, tên bài, thời lượng, đối tượng học sinh; tùy chọn ghi chú yêu cầu.
2. (Tùy chọn) "Chọn tài liệu nguồn" — PDF có lớp chữ, DOCX, PPTX, TXT ≤ 50 MB. Văn bản được trích **ngay trên máy**, chỉ gửi phần chữ (≤ 60.000 ký tự) lên máy chủ AI. PDF dạng ảnh scan chưa đọc được (cần OCR — Giai đoạn 3).
3. "Tạo giáo án": mục tiêu, chuẩn bị, hoạt động khởi động / hình thành kiến thức / luyện tập / vận dụng, phiếu học tập, bài tập phân hóa, đánh giá, câu hỏi tương tác. Công thức hiển thị bằng KaTeX. Mục "Giả định của AI" liệt kê những gì AI tự suy ra — giáo viên cần kiểm tra.
4. "Điều chỉnh bằng AI": nhập yêu cầu sửa (vd. "rút còn 1 tiết"), AI sửa trên giáo án hiện tại.
5. "Lưu" để lưu vào máy (SQLite cục bộ, mở lại được khi ngoại tuyến).

### Ngân hàng câu hỏi
- **Tab Ngân hàng**: lọc theo môn/lớp/chủ đề/mức độ/dạng/từ khóa; thêm/sửa thủ công 6 dạng (trắc nghiệm, đúng/sai, trả lời ngắn, tự luận, ghép nối, điền khuyết — chỗ trống viết `___` (≥ 3 gạch dưới), `[...]` hoặc `(...)`). Công thức viết LaTeX trong `$...$`. Ứng dụng kiểm tra tính nhất quán (chỉ số đáp án hợp lệ, phương án hoặc mục ghép trùng, số chỗ trống khớp số đáp án, tổng điểm thang chấm, dấu `$` và ngoặc `{}` LaTeX cân bằng, câu trùng nội dung…) trước khi lưu.
- **Xuất/Nhập JSON** (định dạng `edu-interactive.question-bank` v1) để sao lưu hoặc chia sẻ; nhập báo lỗi theo từng câu.
- **Tab Sinh bằng AI**: đặt phân bố số câu theo mức độ (nhận biết/thông hiểu/vận dụng/vận dụng cao) và dạng. Bật "Kiểm chứng bằng AI" (khuyên dùng): một lượt AI thứ hai **tự giải độc lập** từng câu và so với đáp án; câu có lỗi kiểm tra hoặc đáp án không khớp được đánh dấu đỏ và **bỏ chọn sẵn**. Giáo viên vẫn phải đọc lại trước khi dùng — kiểm chứng AI giảm nhưng không loại bỏ hoàn toàn sai sót.

### Cài đặt AI (chủ sở hữu)
Nhập/kiểm tra/lưu/xóa key từng nhà cung cấp (chỉ hiện 4 ký tự cuối); chọn nhà cung cấp chính và dự phòng, mô hình, nhiệt độ, số token tối đa, hạn mức yêu cầu/ngày/giáo viên, ngân sách tháng; đơn giá theo mô hình (`model=giá vào/giá ra` USD/1 triệu token) để ước tính chi phí; xem nhật ký sử dụng theo người dùng/tính năng.
