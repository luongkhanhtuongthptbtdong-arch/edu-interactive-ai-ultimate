# Lớp học trên máy này — hướng dẫn nhanh

Không cần thuê máy chủ hay đăng ký dịch vụ nào. Ứng dụng tự chạy lớp học ngay trên laptop của thầy/cô. Học sinh dùng điện thoại **bắt cùng Wi-Fi với laptop**, quét mã QR trên màn chiếu là vào làm bài.

![Màn hình lớp học: mã QR và địa chỉ Wi-Fi của laptop](screenshots/33-local-live-qr.png)

## Phần 1 — Giáo viên (3 bước)

### Bước 1. Cài ứng dụng (một lần)

1. Chạy tệp `EDU-Interactive-AI-Ultimate-…-Setup-x64.exe`.
   - Nếu Windows hiện "Windows protected your PC", bấm **More info** rồi **Run anyway**. Lý do: bộ cài chưa có chữ ký số trả phí.
2. Mở ứng dụng, chọn **Dùng ngay trên máy này** và nhập tên hiển thị.
3. Màn hình hiện **Mã máy**, có dạng `7F3A2-0C9B1-44E0D-A1B2C`. Bấm **Chép**, rồi gửi mã này cho người cấp mã (chủ sở hữu phần mềm) qua Zalo hoặc email.
4. Thầy/cô nhận lại một **mã kích hoạt**: một đoạn dài bắt đầu bằng `EDU1.`.
   - Dán toàn bộ mã vào ô **Mã kích hoạt** rồi bấm **Kích hoạt**.
   - Mã có bị xuống dòng khi dán cũng không sao.
   - Kích hoạt không cần Internet.

### Bước 2. Trước giờ học

- Laptop và điện thoại học sinh bắt **cùng một Wi-Fi**.
- Nếu Wi-Fi trường không dùng được, xem Phần 2.
- Laptop phải **bật trong suốt tiết học**. Nên cắm sạc và tắt chế độ ngủ.

### Bước 3. Trong giờ học

1. Mở **Lớp học tương tác trực tiếp**, chọn **Tạo phiên mới**, chọn câu hỏi từ ngân hàng, rồi bấm **Tạo phiên và lấy mã vào lớp**.
2. Bấm **Chiếu lên màn hình**: mã QR và mã 6 số hiện thật to.
3. Học sinh quét QR, nhập tên (hoặc mã học sinh nếu lớp có danh sách) và vào lớp.
4. Lần đầu dùng trên laptop, nếu ứng dụng hiện nút **Cho phép học sinh kết nối**:
   - Bấm nút đó.
   - Chọn **Có/Yes** ở hộp thoại của Windows.
   - Chỉ cần làm một lần.
5. Bấm **Mở câu hỏi**. Học sinh trả lời, thầy/cô thấy kết quả ngay. Bấm **Công bố đáp án** khi muốn học sinh xem kết quả.

## Phần 1b — Bài giảng tương tác: chiếu slide, học sinh nhận slide và trả lời trên điện thoại

Cách dùng giống ClassPoint: thầy/cô chiếu bài giảng như bình thường, xen giữa là các **slide hoạt động**. Học sinh quét QR một lần, sau đó điện thoại **tự chuyển theo slide đang chiếu**. Tới slide hoạt động thì học sinh trả lời ngay trên điện thoại.

![Bài PowerPoint đã nhập: giữ hình thức, có ghi chú và chữ của slide](screenshots/42-import-pptx.png)

### Chuẩn bị bài (trước giờ học)

1. **Đưa bài PowerPoint vào ứng dụng.** Vào **Thiết kế bài trình chiếu**, bấm **Nhập bài giảng (PowerPoint, PDF)**, rồi chọn tệp `.pptx`, `.ppt` hoặc `.pdf`.
   - Máy có **Microsoft PowerPoint**: ứng dụng nhờ PowerPoint chuyển bài. Slide **giữ nguyên hình thức** như bài gốc.
   - Máy không có PowerPoint nhưng có **LibreOffice** (miễn phí, tải ở libreoffice.org): ứng dụng dùng LibreOffice. Hình thức gần giống bài gốc, một số phông chữ có thể khác.
   - Máy không có cả hai: ứng dụng tự đọc tệp `.pptx` và lấy **chữ, ảnh, ghi chú**. Bố cục và màu nền của bài gốc **không giữ được**; ứng dụng báo rõ điều này. Tệp `.ppt` cũ cần PowerPoint hoặc LibreOffice.
   - Slide đang **ẩn** được bỏ qua. **Ghi chú người trình bày** được giữ (chỉ thầy/cô thấy). Chữ của từng slide được lưu kèm để AI đọc.
   - **Hiệu ứng động, video, âm thanh** không chuyển sang được.
   - Tệp có mật khẩu: bỏ mật khẩu trước (PowerPoint → File → Info → Protect Presentation).
   - Cũng có thể soạn slide ngay trong ứng dụng, hoặc bấm **Tạo từ giáo án**.
2. **Thêm hoạt động.** Chọn slide, mở thẻ **Tương tác** trên thanh công cụ, rồi bấm một loại hoạt động. Slide hoạt động mới nằm ngay sau slide đang chọn.
   - **Trắc nghiệm, Đúng/Sai, Trả lời ngắn**: chấm điểm tự động.
   - **Đám mây từ, Bình chọn, Trả lời mở**: không chấm điểm. Dùng để khởi động, hỏi ý kiến, hoặc kiểm tra nhanh mức hiểu bài.
   - **Câu hỏi từ ngân hàng**: lấy câu đã có sẵn.
3. **Cho AI tạo câu hỏi từ slide** (cần API key, xem Phần 3).
   - Chọn slide, bấm **AI tạo câu hỏi từ slide**, chọn dạng câu và số câu.
   - Ứng dụng **tự kiểm tra lại đáp án** AI đưa ra. Câu bị phát hiện sai **không cho chèn**.
   - Thầy/cô vẫn nên đọc lại từng câu trước khi chèn.
   - Đáp án và lời giải nằm trong **ghi chú người trình bày**. Học sinh không nhận được phần này.
4. Bấm **Lưu**.

![AI tạo câu hỏi từ nội dung slide; câu sai đáp án bị đánh dấu](screenshots/37-ai-questions-from-slide.png)

### Trong giờ học

1. Bấm **Trình chiếu + lớp học**, rồi bấm **Mở lớp cho học sinh (QR)**.
   - Chọn **Lớp mở**: học sinh tự nhập tên.
   - Hoặc chọn lớp có danh sách: học sinh nhập mã học sinh.
2. Mã QR hiện to trên màn chiếu. Chờ học sinh quét xong, rồi bấm **Bắt đầu trình chiếu →**.
   - Học sinh vào muộn: bấm phím **Q** để hiện lại mã QR.
3. Chuyển slide bằng phím mũi tên hoặc bút trình chiếu. Điện thoại học sinh chuyển theo.
   - Học sinh có thể **xem lại** các slide đã chiếu.
   - Học sinh **không xem trước** được slide chưa chiếu.
4. Tới slide hoạt động, bấm **Bắt đầu hoạt động (B)**.
   - Góc màn chiếu hiện số học sinh đã trả lời.
   - Bấm **Kết quả (R)** để chiếu biểu đồ hoặc đám mây từ. Tên học sinh được ẩn, trừ khi chọn **Hiện tên**.
   - Ở danh sách câu trả lời có thể **ẩn** câu không phù hợp.
   - Bấm **Công bố đáp án (A)** để điện thoại học sinh hiện đúng/sai.
5. Hết giờ, bấm **Kết thúc lớp học**. Kết quả và bảng điểm (CSV) xem lại ở **Lớp học tương tác trực tiếp**.

| Màn chiếu | Điện thoại học sinh |
|---|---|
| ![Đám mây từ trên màn chiếu](screenshots/39-presenter-word-cloud.png) | ![Học sinh nhận slide trên điện thoại](screenshots/38-phone-slide.png) |

Học sinh chỉ nhận được nội dung slide. **Ghi chú người trình bày, đáp án và lời giải không được gửi** tới điện thoại, cho tới khi thầy/cô bấm Công bố đáp án.

## Phần 1c — AI soạn bài và thiết kế slide như PowerPoint

### AI soạn cả bài trình chiếu
1. Ở **Trang chủ**, bấm **AI soạn bài trình chiếu** (hoặc thẻ **AI** trong màn hình thiết kế).
2. Chọn môn, lớp, gõ tên bài. Có thể chọn một **giáo án đã lưu** để AI bám theo.
3. Chọn các hoạt động muốn có (đám mây từ, trắc nghiệm, Đúng/Sai, bình chọn…), số slide, rồi bấm **Soạn bằng AI** (khoảng 1–2 phút).
4. Bài mở ngay trong màn hình thiết kế. Ứng dụng đã cho AI **giải lại từng câu** để đối chiếu đáp án. Slide có nghi vấn ghi **"⚠ CẦN KIỂM TRA"** trong ghi chú — sửa xong mới dạy.

![AI soạn bài trình chiếu: cảnh báo câu nghi sai đáp án](screenshots/44-ai-deck.png)

### Thiết kế slide trực tiếp
- Thanh công cụ có các thẻ **Trang đầu, Chèn, Thiết kế, Tương tác, AI, Trình chiếu** như PowerPoint.
- **Bấm đúp** vào tiêu đề/nội dung trên slide để gõ trực tiếp. Thẻ **Chèn**: hộp chữ, công thức (ví dụ `$\frac{a}{b}$`), hình, ảnh từ máy hoặc thư viện. Có thể dán ảnh chụp màn hình bằng **Ctrl+V**.
- Kéo để di chuyển, kéo ô vuông nhỏ để đổi cỡ (giữ Shift giữ tỉ lệ). Bảng bên phải đổi màu chữ, màu nền, viền, cỡ chữ.
- Phím tắt: Ctrl+Z hoàn tác, Ctrl+Y làm lại, Ctrl+S lưu, Ctrl+D nhân bản, Delete xóa, mũi tên dịch chuyển, F5 trình chiếu.
- **Xuất PowerPoint**: hộp chữ, hình và ảnh trở thành đối tượng PowerPoint sửa được.

![Thiết kế slide kiểu PowerPoint](screenshots/45-editor-powerpoint.png)

### Mở lớp bằng QR ngay
- **Trang chủ → Mở lớp – QR**: chọn bài, bấm **Dạy – hiện QR**. Lớp mở và mã QR hiện ngay trên màn chiếu.
- Trong màn hình thiết kế: nút **QR vào lớp** ở góc trên.

### Dạy bằng chính PowerPoint (Add-in) — chỉ Windows, chế độ "Lớp học trên máy này"
1. Vào **Lớp học tương tác trực tiếp → PowerPoint Add-in** (hoặc thẻ **Trình chiếu → Cài PowerPoint Add-in** trong màn hình thiết kế), bấm **Cài vào PowerPoint**.
2. Windows hỏi có tin cậy chứng chỉ **"EDU INTERACTIVE localhost CA"** — chọn **Yes**. Chứng chỉ chỉ dùng cho kết nối bên trong chính máy này; ứng dụng đã hủy khóa ký nên không dùng được cho trang web khác.
3. **Đóng hẳn PowerPoint rồi mở lại.** Trên thẻ **Home** có nút **EDU INTERACTIVE** (nếu không thấy: Home → Add-ins → Developer Add-ins).
4. Bấm **Lấy mã ghép nối** trong ứng dụng EDU, nhập mã 6 số vào bảng add-in. Mã dùng một lần, hết hạn sau 10 phút.
5. Trong PowerPoint: chọn phiên đang mở, **Chèn slide mã vào lớp + QR**, mở/đóng/công bố câu hỏi. Ứng dụng EDU phải đang mở.
- Gỡ: bấm **Gỡ Add-in** (Windows hỏi xác nhận xóa chứng chỉ).

![Mã ghép nối Add-in](screenshots/47-addin-pairing.png)

## Phần 2 — Học sinh quét QR mà không vào được

Làm lần lượt:

1. **Điện thoại học sinh có đang bắt đúng Wi-Fi của laptop không?**
   - Học sinh phải tắt 4G/5G hoặc bắt đúng Wi-Fi.
   - Địa chỉ trong QR có dạng `http://192.168.x.x:8787`, chỉ mở được khi điện thoại ở cùng mạng với laptop.
2. **Tường lửa Windows.** Bấm **Cho phép học sinh kết nối** trong màn hình lớp học, rồi chọn Có/Yes.
3. **Wi-Fi trường chặn các máy nói chuyện với nhau.** Nhiều mạng trường/quán cà phê bật "cách ly thiết bị" (client isolation). Cách khắc phục:
   - **Cách A (dễ nhất): dùng điểm phát Wi-Fi từ điện thoại của thầy/cô.** Bật "Điểm phát sóng cá nhân", rồi cho laptop và học sinh cùng bắt Wi-Fi đó.
     - Học sinh không tốn dữ liệu 4G của thầy/cô: bài làm đi thẳng từ điện thoại học sinh tới laptop.
     - Mỗi điện thoại thường chỉ cho khoảng 10–15 máy kết nối. Lớp đông nên dùng **bộ phát Wi-Fi riêng** (router du lịch), loại rẻ khoảng 200–400 nghìn đồng.
   - **Cách B: laptop tự phát Wi-Fi.** Vào Windows Settings → Network & Internet → **Mobile hotspot**, bật lên. Trong màn hình lớp học, ở ô **Mạng dùng cho QR**, chọn **Điểm phát của laptop**.
4. **Laptop có nhiều mạng** (dây mạng + Wi-Fi). Ở ô **Mạng dùng cho QR**, chọn đúng mạng mà học sinh đang bắt.

Thử nhanh trước giờ học: dùng điện thoại của thầy/cô, bắt cùng Wi-Fi, quét QR. Mở được trang "Vào lớp học" là học sinh cũng vào được.

## Phần 3 — Những điều cần biết

| Nội dung | Chi tiết |
|---|---|
| Số học sinh | Đã kiểm thử 60 học sinh × 8 câu: không lỗi, trễ dưới 0,2 giây (xem `docs/LOAD_TEST.md`). Giới hạn thực tế thường nằm ở bộ phát Wi-Fi. |
| Dữ liệu | Lớp, học sinh, bài làm lưu **trên laptop này**, trong thư mục dữ liệu của ứng dụng. Nên sao lưu thư mục `%APPDATA%\EDU INTERACTIVE AI ULTIMATE` định kỳ. |
| AI | Chức năng AI vẫn cần **Internet** và **API key** của chính thầy/cô (mục **Cài đặt AI**). API key được mã hóa và chỉ lưu trên máy này; học sinh không bao giờ thấy. Tài khoản ChatGPT Plus / Gemini Advanced **không** có API key. |
| Không dùng được | PowerPoint Add-in (cần máy chủ có HTTPS). Học sinh ở nhà làm bài qua Internet (cần máy chủ của trường; xem `docs/VPS_SETUP.md`). |
| Bảo mật | Điện thoại học sinh chỉ dùng được trang vào lớp và trang làm bài. Đăng nhập, quản lý lớp, AI, cài đặt chỉ dùng được trên chính laptop. Mạng nội bộ dùng `http` (không mã hóa), như các ứng dụng trình chiếu trong lớp khác. Bài làm trắc nghiệm không phải thông tin nhạy cảm, nhưng không nên nhập thông tin cá nhân nhạy cảm của học sinh. |
| Mã kích hoạt | Gắn với **một máy**: đổi máy thì xin mã mới. Hết hạn thì dán mã gia hạn trong mục **Quản lý bản quyền**. Chỉnh lùi đồng hồ máy tính sẽ khóa ứng dụng cho tới khi chỉnh lại đúng giờ. |

## Phần 4 — Chủ sở hữu phần mềm: cấp mã kích hoạt

Mã kích hoạt được **ký số** bằng khóa riêng của chủ sở hữu. Ứng dụng chỉ chứa khóa **công khai**, nên kiểm tra được mã nhưng không thể tự tạo mã.

### Làm một lần: tạo khóa và nhúng khóa công khai vào bộ cài

1. Mở ứng dụng trên máy của chủ sở hữu.
2. Vào trang cấp mã:
   - từ màn hình kích hoạt: chọn **Tôi là chủ sở hữu phần mềm → cấp mã**;
   - hoặc từ **Quản lý bản quyền**: chọn **Chủ sở hữu: cấp mã kích hoạt**.
3. Ở **Tạo khóa chủ sở hữu**, đặt mật khẩu (tối thiểu 10 ký tự) rồi chọn nơi lưu tệp khóa `edu-khoa-chu-so-huu-….json`.
   - Tệp này đã được mã hóa bằng mật khẩu (scrypt + AES-256-GCM). Khóa riêng không bao giờ được ghi ra dạng rõ.
   - **Sao lưu tệp khóa ra USB/ổ đĩa khác và nhớ mật khẩu.** Mất tệp hoặc mật khẩu thì không cấp mã mới được, và phải phát hành bộ cài mới với khóa mới.
4. Bấm **Lưu khóa công khai (.pem)**.
5. Trên GitHub, vào kho mã nguồn → **Settings → Secrets and variables → Actions → New repository secret**.
   - Tên: `LICENSE_PUBLIC_KEYS_PEM`
   - Giá trị: toàn bộ nội dung tệp `.pem` vừa lưu, gồm cả các dòng `-----BEGIN PUBLIC KEY-----` / `-----END PUBLIC KEY-----`.
   - Đây là khóa **công khai**. Không bao giờ dán tệp khóa riêng hay mật khẩu vào GitHub.
6. Vào **Actions → CI → Run workflow**. Khi chạy xong, tải bộ cài ở mục **Artifacts → windows-installers**.
   - Muốn có trang tải chính thức: tạo thẻ phiên bản (ví dụ `v0.2.0`), CI sẽ tự đưa bộ cài lên **Releases**.
7. Phát bộ cài mới này cho giáo viên. Trong trang cấp mã, dòng trạng thái sẽ hiện **Bản cài này chấp nhận khóa**.

> Bộ cài build khi chưa có secret `LICENSE_PUBLIC_KEYS_PEM` là **bộ cài thử nghiệm**: nó dùng khóa phát triển, nên mã do chủ sở hữu ký sẽ bị báo "khóa không được tin cậy". Đây là thiết kế đúng, không phải lỗi.

### Mỗi lần có giáo viên mới

1. Mở trang cấp mã và **Mở khóa chủ sở hữu**: nhập mật khẩu, rồi chọn tệp khóa.
2. Nhập **Mã máy** do giáo viên gửi và tên giáo viên/trường.
3. Chọn gói, ví dụ **Dùng thử 7 ngày** hoặc **Tiêu chuẩn 1 năm**, hoặc tự nhập số ngày.
4. Bấm **Tạo mã kích hoạt**, rồi **Chép mã** và gửi cho giáo viên.
5. Bảng **Nhật ký mã đã cấp** lưu ngày cấp, giáo viên, mã máy, gói và hạn dùng trên máy chủ sở hữu.
   - Nhật ký không lưu toàn văn mã.

**Giới hạn cần biết:** không có máy chủ trung tâm nên **không thu hồi được** mã đã cấp trước khi hết hạn. Vì vậy:
- Dùng thời hạn ngắn với người mới (ví dụ 7 ngày dùng thử, hoặc 1 học kỳ).
- Gia hạn bằng mã mới.

Muốn thu hồi tức thì và quản lý tập trung thì cần máy chủ của trường (`docs/VPS_SETUP.md`). Ứng dụng vẫn hỗ trợ chế độ đó: chọn **Kết nối máy chủ của trường**.
