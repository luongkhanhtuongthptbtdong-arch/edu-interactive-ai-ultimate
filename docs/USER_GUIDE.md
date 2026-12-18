# Hướng dẫn sử dụng — EDU INTERACTIVE AI ULTIMATE

## Cài đặt trên Windows 10/11 (64-bit)
- **Bộ cài**: chạy `EDU-Interactive-AI-Ultimate-<phiên bản>-Setup-x64.exe` → chọn ngôn ngữ → chọn thư mục → Cài đặt. Bộ cài tạo biểu tượng trên Desktop và Start Menu. Không cần quyền quản trị: ứng dụng cài cho tài khoản Windows hiện tại.
- **Bản Portable**: chạy trực tiếp `…-portable.exe` (có thể để trên USB), không cần cài.
- Nếu Windows hiện "Windows protected your PC" (bộ cài chưa ký số): bấm "More info" → "Run anyway". Chỉ làm vậy với tệp tải từ nguồn chính thức của trường/chủ sở hữu.
- **Gỡ cài đặt**: Settings → Apps → "EDU INTERACTIVE AI ULTIMATE" → Uninstall. Dữ liệu cá nhân (học liệu, ngân hàng câu hỏi, cài đặt) trong `%APPDATA%\EDU INTERACTIVE AI ULTIMATE` **được giữ lại** để cài lại không mất. Muốn xóa hẳn thì xóa thư mục này sau khi gỡ.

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

## Học liệu và công cụ (Giai đoạn 3) — dùng được khi ngoại tuyến (trừ "Đọc đề bằng AI")

### Thư viện học liệu
- **Thêm học liệu**: chọn một hoặc nhiều tệp (PDF, DOCX, PPTX, TXT, ảnh PNG/JPEG, video, âm thanh…; tối đa 500 MB/tệp). Ứng dụng **sao chép** tệp vào thư mục riêng, tệp gốc giữ nguyên. Tệp trùng nội dung bị bỏ qua. Tệp chạy được (.exe, .js…) không được nhận.
- Chữ trong PDF/DOCX/PPTX/TXT được đọc tự động để **tìm kiếm theo nội dung**; gõ không dấu vẫn tìm được ("tam giac vuong").
- Mỗi học liệu: Mở (bằng phần mềm mặc định), Quét (ảnh), xem/sửa nội dung chữ, sửa thông tin (môn, lớp, chủ đề, thẻ), mở thư mục, lưu bản sao, xóa.
- Ở **Soạn bài giảng AI**, chọn "Từ thư viện học liệu" để dùng tài liệu có sẵn làm nguồn.

### Quét ảnh và nhận dạng văn bản
1. "Chọn ảnh" (PNG/JPEG ≤ 30 MB) hoặc "Từ thư viện" (hoặc nút "Quét" ở Thư viện).
2. **Nhận dạng chữ (OCR)** — chạy hoàn toàn trên máy, tiếng Việt/Anh. Kết quả có độ tin cậy; sửa trực tiếp trong ô văn bản, rồi Sao chép / Lưu .txt / Lưu vào thư viện. OCR tốt với chữ in rõ; chữ viết tay, công thức (phân số, căn, mũ) và hình vẽ thường sai.
3. **Đọc đề bằng AI** (cần Internet + AI đã cấu hình): chọn "Chỉ chép & chuẩn hóa đề" hoặc "Chép đề và giải từng bước". Kết quả tách riêng:
   - *Dữ kiện quan sát được* (ghi rõ lấy từ chữ đề hay trên hình),
   - *Suy luận* (điều AI suy ra, kèm căn cứ),
   - *Không đọc rõ*.
   Ứng dụng tự kiểm tra: số liệu nào trong đề chuẩn hóa **không có trong ảnh** sẽ bị báo lỗi đỏ (AI có thể đã tự thêm) — hãy sửa trước khi dùng.
4. "Đưa vào ngân hàng câu hỏi": mở trình soạn câu hỏi với đề và đáp án (nếu có) để giáo viên sửa rồi lưu.
- Ảnh gửi cho AI được thu nhỏ (≤ 2048 px); máy chủ không lưu ảnh. Không dùng ảnh có thông tin cá nhân học sinh.

### Công cụ Toán học
- **Soạn công thức**: gõ LaTeX hoặc bấm bảng ký hiệu; xem trước ngay; có thể gõ biểu thức thường (vd `(x^2-1)/(2x+3)`) rồi bấm "Dùng" để chuyển sang LaTeX. Sao chép LaTeX (dùng trong giáo án/câu hỏi với `$...$`) hoặc MathML.
- **Đồ thị hàm số**: tối đa 4 hàm (`sin(x)`, `2x^2-1`, `1/(x-1)`, `sqrt(x)`, `|x|`, `log(2, x)`…; lượng giác theo radian; số thập phân dùng dấu chấm). Hiển thị nghiệm, cực trị, giao điểm (giá trị gần đúng), bảng giá trị; xuất SVG/PNG để chèn vào tài liệu.
- **Giải phương trình**: bậc hai (hiển thị Δ hoặc Δ' khi b chẵn, nghiệm rút gọn căn) và hệ 2–3 ẩn; nhập số nguyên, thập phân hoặc phân số (`-1/3`); kết quả chính xác + các bước, sao chép được dạng LaTeX.

## Tài liệu, đề kiểm tra và trình chiếu (Giai đoạn 4) — dùng được khi ngoại tuyến

### Xuất Word, PowerPoint, PDF
- **Tạo đề kiểm tra theo ma trận** (tab đầu tiên):
  1. Nhập tên bài kiểm tra, môn, lớp, thời gian, năm học, hai dòng tiêu đề trái (Sở/Trường).
  2. Lập ma trận: mỗi **phần** chọn dạng câu và điểm mỗi câu; mỗi **dòng** chọn chương (hoặc "Mọi chương"), mức độ, số câu. Cột "Có trong ngân hàng" cho biết số câu sẵn có (đỏ nếu thiếu). Nút **Cấu trúc 2025** điền sẵn: 12 câu trắc nghiệm × 0,25 + 4 câu Đúng/Sai × 1 + 6 câu trả lời ngắn × 0,5 = 10 điểm.
  3. Bấm **Kiểm tra ma trận**: ứng dụng báo chính xác phần nào thiếu bao nhiêu câu, câu nào lỗi (đáp án ngoài phạm vi, phương án trùng, công thức lỗi…) và tổng điểm. Có lỗi thì không tạo được đề — sửa câu trong **Ngân hàng câu hỏi** trước.
  4. Chọn số mã đề, mã bắt đầu (vd 101), định dạng Word và/hoặc PDF, bấm **Tạo … mã đề + đáp án**, chọn thư mục. Ứng dụng tạo thư mục mới (không ghi đè) gồm từng mã đề và tệp **Đáp án và hướng dẫn chấm** (bảng đáp án mọi mã, thang điểm, lời giải chi tiết, ma trận đề thực tế).
  - **Hạt giống trộn đề**: giữ nguyên hạt giống và ma trận ⇒ tạo lại ra đúng bộ đề cũ (để in lại). Đổi hạt giống ⇒ bộ đề mới.
  - Câu có phương án kiểu "Cả A và B", "Tất cả các đáp án trên" **không bị trộn phương án**. Ý a)–d) của câu Đúng/Sai mặc định không trộn.
  - Ứng dụng chỉ chọn và sắp xếp câu có sẵn trong ngân hàng, **không tự sinh hay sửa câu hỏi**.
- **Xuất giáo án**: chọn giáo án đã lưu → Word, PDF hoặc HTML5 (mở bằng trình duyệt, không cần mạng).
- Trong tệp **Word**, công thức là **phương trình Word** (bấm vào để sửa bằng trình soạn phương trình), không phải ảnh. Trang A4, lề trái 3 cm, các lề khác 2 cm, Times New Roman 13. *Lưu ý: đã kiểm tra bằng LibreOffice; nếu một công thức hiển thị sai trong Microsoft Word, hãy báo lại kèm mã LaTeX.*

### Thiết kế bài trình chiếu
- **Bài trình chiếu mới** hoặc **Tạo từ giáo án** (dùng đúng nội dung giáo án; hướng dẫn cho giáo viên nằm trong ghi chú slide).
- Thêm slide theo bố cục: Trang tiêu đề, Tiêu đề mục, Nội dung, Hai cột, Hình ảnh + nội dung (ảnh lấy từ Thư viện học liệu), Câu hỏi trắc nghiệm; hoặc **Câu hỏi từ ngân hàng** (chọn nhiều câu trắc nghiệm).
- Ô nội dung: mỗi dòng một đoạn; dòng bắt đầu bằng `- ` là gạch đầu dòng; công thức trong dòng `$x^2$`; dòng chỉ chứa `$$...$$` là công thức khối.
- **Trình chiếu**: ←/→, PageUp/PageDown, Space; Esc để thoát. Với slide câu hỏi, lần bấm đầu tiên hiện đáp án đúng (khung xanh), lần sau sang slide.
- **Xuất PowerPoint**: tiêu đề, đoạn chữ, gạch đầu dòng, khung phương án là đối tượng PowerPoint sửa được. **Đoạn có công thức được chèn dạng ảnh** (PowerPoint không nhận phương trình qua thư viện xuất hiện tại); mã LaTeX gốc nằm trong **ghi chú slide** để sửa lại khi cần. Đáp án câu hỏi cũng nằm trong ghi chú.
- **Xuất PDF**: mỗi slide một trang 16:9.

## Lớp học tương tác, quản lý lớp, thống kê (Giai đoạn 5) — cần kết nối máy chủ

### Quản lý lớp học và học sinh
- **Thêm lớp** (tên, khối, môn, năm học). **Dán danh sách…**: dán cột họ tên từ Excel/Word (mỗi dòng một em; số thứ tự và các cột phụ sau Tab được bỏ qua; tối đa 100 em/lớp).
- Mỗi học sinh có **mã học sinh** 6 ký tự (không có chữ dễ nhầm O/0, I/1). **Xuất mã học sinh (CSV)** để in và phát riêng cho từng em. Mã bị lộ ⇒ bấm biểu tượng chìa khóa để cấp mã mới.
- Chỉ lưu họ tên và mã. Xóa học sinh ⇒ xóa luôn bài làm của em; xóa lớp ⇒ xóa danh sách và bài làm. Lớp cũ có thể **Lưu trữ** thay vì xóa. Xem [DATA_POLICY.md](DATA_POLICY.md).

### Lớp học tương tác trực tiếp
1. **Tạo phiên mới**: đặt tên, chọn cách vào lớp — **Theo danh sách lớp** (học sinh nhập mã học sinh; điểm ghi vào thống kê từng em) hoặc **Tự do** (học sinh tự nhập tên). Lọc ngân hàng câu hỏi theo môn/khối/dạng/mức độ, tích chọn → **Thêm … câu vào phiên**; sắp xếp, sửa điểm từng câu (mặc định: trắc nghiệm 0,25; Đúng/Sai 1; trả lời ngắn 0,5; tự luận = tổng thang chấm). Câu có lỗi nhất quán (đáp án ngoài phạm vi, phương án trùng, LaTeX lỗi…) bị từ chối.
2. Màn hình phiên hiện **mã 6 số**, **mã QR** và đường link. Bấm **Chiếu lên màn hình** để chiếu cho cả lớp (Esc để thoát). Học sinh dùng điện thoại quét QR (hoặc mở link, nhập mã) → nhập mã học sinh/tên → vào lớp, không cần cài đặt hay tài khoản.
   - Nếu link là `localhost`, điện thoại học sinh **không mở được**: quản trị máy chủ cần đặt `PUBLIC_BASE_URL` (xem DEPLOYMENT.md mục 10), hoặc kết nối ứng dụng tới máy chủ bằng địa chỉ mạng LAN.
3. Chọn câu bên trái → **Mở câu hỏi**: câu hiện ngay trên máy học sinh (thời gian thực). Học sinh nộp/sửa bài đến khi giáo viên **Đóng nhận bài** hoặc mở câu khác. Ô "Đã nộp", phân bố phương án và danh sách bài làm cập nhật trực tiếp.
4. **Công bố đáp án**: học sinh thấy đúng/sai, điểm, đáp án và lời giải của câu đó. Trước khi công bố, máy học sinh **không nhận** đáp án. Nút "Xem đáp án (chỉ giáo viên)" chỉ hiện trên máy giáo viên (cẩn thận khi đang chiếu màn hình).
5. **Chấm tự động**: trắc nghiệm; Đúng/Sai theo thang 2025 (đúng 1/2/3/4 ý = 10/25/50/100% điểm câu); trả lời ngắn (chấp nhận `1,5` = `1.5` = `3/2`, không phân biệt hoa thường/khoảng trắng); điền khuyết, ghép đôi tính theo tỉ lệ. **Tự luận**: nhập điểm từng bài trong bảng "Bài làm" rồi bấm Lưu. Có thể sửa điểm tự động bất kỳ (ví dụ đáp án trả lời ngắn viết theo cách khác).
6. **Kết thúc phiên**: học sinh xem tổng điểm của mình. **Bảng điểm CSV** (mở bằng Excel) gồm điểm từng câu, tổng điểm. Phiên mở quá 12 giờ tự kết thúc.
- Mạng chập chờn: trang học sinh tự kết nối lại và hỏi lại máy chủ mỗi 4 giây; tải lại trang không mất phiên (lưu trên trình duyệt). Giáo viên có thể **mời học sinh ra khỏi phiên** (nút ×).

### Thống kê kết quả
- Tổng quan (số lớp, học sinh, phiên, bài nộp), tỉ lệ điểm từng phiên, theo **mức độ nhận thức** và **dạng câu**.
- **Theo lớp**: từng học sinh — số phiên tham gia, số câu đã làm/đúng, điểm, tỉ lệ, bài chờ chấm; sắp xếp theo tỉ lệ; **Xuất CSV**.
- Quy ước: chỉ tính câu đã mở; câu không nộp = 0 điểm; bài tự luận chưa chấm không tính (đếm ở cột "Chờ chấm").

## Bài giảng eLearning (SCORM) và PowerPoint Add-in (Giai đoạn 6)

### Xuất bài giảng eLearning/SCORM
1. Mở **Xuất bài giảng eLearning/SCORM**. Nhập tiêu đề (hiện trong LMS), chọn chuẩn: **SCORM 1.2** (tương thích rộng nhất) hoặc **SCORM 2004 3rd Edition**.
2. (Tùy chọn) chọn một **bài trình chiếu** đã soạn — học sinh xem từng slide, công thức hiển thị như bản xem trước.
3. (Tùy chọn) chọn câu từ **ngân hàng câu hỏi** bên phải (trắc nghiệm, Đúng/Sai, trả lời ngắn, điền khuyết, ghép đôi; tự luận không đưa vào vì cần người chấm). Sắp xếp thứ tự, đặt điểm từng câu, **% điểm đạt**, có hiện đáp án/lời giải sau khi nộp và có cho làm lại không.
4. Bấm **Đóng gói SCORM** và lưu tệp `.zip`. Tải nguyên tệp này lên LMS (Moodle: *Thêm hoạt động → SCORM package*), không giải nén.
5. LMS nhận: hoàn thành/đạt, điểm (%), thời gian học, kết quả từng câu; học sinh thoát giữa chừng sẽ học tiếp đúng chỗ.
- Lưu ý: gói tự chấm ngay trên máy học sinh nên **đáp án nằm trong gói** — dùng cho luyện tập/ôn tập, không dùng cho bài thi cần giữ bí mật đề. Mở trực tiếp tệp `index.html` (ngoài LMS) vẫn xem được nhưng có thông báo "kết quả KHÔNG được ghi".

### PowerPoint Add-in "Lớp học EDU"
- Cần: máy chủ trường chạy **HTTPS** và Microsoft PowerPoint (Microsoft 365 bản mới hoặc PowerPoint trên web). Cách cài: xem mục *Điều khiển phiên ngay trong PowerPoint* trong trang **Lớp học tương tác trực tiếp** (có đường dẫn manifest).
- Bấm nút **Lớp học EDU** trên thẻ Home ⇒ bảng điều khiển bên phải. Đăng nhập tài khoản giáo viên (mỗi lần mở bảng).
- **Lớp học trực tiếp**: chọn phiên đang mở (tạo phiên trong ứng dụng Desktop) ⇒ **Chèn slide mã vào lớp + QR**; mở/ngừng nhận/công bố đáp án từng câu, xem số học sinh đã trả lời theo thời gian thực; **Thêm thành slide** để đưa đề câu hỏi (không kèm đáp án) thành slide chữ sửa được.
- **Chèn công thức**: gõ LaTeX, xem trước, chọn cỡ/màu ⇒ chèn vào slide đang chọn dạng ảnh vector SVG (muốn sửa: chỉnh LaTeX và chèn lại).
- PowerPoint bản cũ thiếu API cần thiết sẽ hiện thông báo và tắt chức năng tương ứng.
- **Trạng thái**: add-in mới được kiểm thử bằng môi trường giả lập Office, chưa thử trên PowerPoint thật.


## Câu hỏi thường gặp
- **Học sinh không vào được lớp**: kiểm tra điện thoại và máy chủ cùng mạng (hoặc máy chủ có địa chỉ Internet), mã 6 số còn hiệu lực (phiên chưa kết thúc). Nếu cả trường dùng chung một mạng và nhiều lớp vào cùng lúc, chủ sở hữu có thể tăng `LIVE_JOIN_LIMIT_PER_IP` trên máy chủ.
- **"Quá nhiều yêu cầu"**: đợi một phút rồi thử lại. Nếu lặp lại thường xuyên, báo chủ sở hữu tăng `RATE_LIMIT_PER_MIN`.
- **Ứng dụng báo hết hạn dùng ngoại tuyến**: kết nối Internet rồi bấm "Xác thực lại" trong Quản lý bản quyền.
- **Chức năng AI báo chưa cấu hình**: chủ sở hữu cần nhập API key trả phí của OpenAI/Gemini trong "Cài đặt AI". Tài khoản ChatGPT/Gemini thông thường không dùng được.
