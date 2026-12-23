# Nhật ký thay đổi

## 0.2.0 — chưa phát hành (đã kiểm thử tự động)

### AI soạn giảng & thiết kế kiểu PowerPoint (23/12/2026)
- **Sửa lỗi AI soạn bài**: mô hình bị Google/OpenAI ngừng ⇒ tự chọn mô hình còn dùng được và chạy lại (ghi nhật ký); nút "Tự chọn" mô hình; nhận đúng lỗi key Gemini sai (HTTP 400), hết hạn mức theo phút/ngày (chờ đúng thời gian Google yêu cầu), phản hồi bị cắt (tự tăng giới hạn token, mặc định 16 000); chỉ có key một nhà cung cấp thì tự dùng nhà cung cấp đó; thông báo lỗi tiếng Việt kèm nút "Mở Cài đặt AI".
- **AI soạn bài trình chiếu tương tác**: từ chủ đề hoặc giáo án đã lưu → slide nội dung xen hoạt động điện thoại; đáp án được kiểm tra và AI giải lại để đối chiếu; slide nghi sai ghi "⚠ CẦN KIỂM TRA".
- **Trình soạn giao diện kiểu PowerPoint**: thanh công cụ dạng thẻ; kéo thả, đổi cỡ, đường gióng; bấm đúp gõ chữ ngay trên slide; hộp chữ có công thức, hình, ảnh từ máy/thư viện/dán; màu, cỡ chữ, căn lề; hoàn tác/làm lại; phím tắt; bố cục slide trống. Xuất PowerPoint thành hộp chữ/hình/ảnh PowerPoint thật.
- **Mở lớp – QR ngay trên ứng dụng**: Trang chủ có lối vào AI soạn bài trình chiếu, Thiết kế, Nhập PowerPoint/PDF, Mở lớp – QR (chọn bài → QR hiện ngay).
- **Cài PowerPoint Add-in một chạm** (Lớp học trên máy này, Windows): HTTPS chỉ trên máy (chứng chỉ localhost do CA riêng giới hạn `localhost`, khóa CA hủy sau khi ký), đăng ký manifest cho tài khoản Windows hiện tại, **mã ghép nối 6 số** để đăng nhập trong PowerPoint; nút Gỡ. Lệnh cũng có ở thẻ "Trình chiếu" của trình soạn.
- Kiểm thử: 218 test; E2E ClassPoint 20 bước; `--self-test-addin` trên CI Windows.

### Bài giảng tương tác kiểu ClassPoint — học sinh nhận slide và trả lời trên điện thoại
- **Nhập trực tiếp PowerPoint (.pptx, .ppt) hoặc PDF**. Bài PowerPoint được chuyển bằng Microsoft PowerPoint trên máy (PowerShell/COM), hoặc LibreOffice nếu không có PowerPoint: mỗi trang thành một slide ảnh, giữ nguyên hình thức. Máy không có cả hai: tự đọc tệp .pptx (chữ, ảnh, ghi chú), báo rõ bố cục gốc không giữ được. Tiêu đề, chữ (cho AI) và ghi chú người trình bày lấy từ tệp .pptx; bỏ slide ẩn.
- **Slide hoạt động** xen giữa bài: trắc nghiệm, Đúng/Sai, trả lời ngắn (chấm tự động) và **đám mây từ, bình chọn, trả lời mở** (không chấm điểm); lấy câu từ ngân hàng.
- **AI tạo câu hỏi từ nội dung slide** (một slide hoặc cả bài), dùng bước kiểm tra nhất quán sẵn có: câu bị phát hiện sai đáp án không chèn được.
- **Trình chiếu + lớp học**: mở lớp ngay trong lúc chiếu, mã QR toàn màn hình, phím tắt (B bắt đầu/dừng, R kết quả, A công bố đáp án, Q hiện QR), đếm học sinh đã trả lời, biểu đồ/đám mây từ, ẩn câu trả lời không phù hợp, ẩn/hiện tên.
- **Điện thoại học sinh nhận slide** đang chiếu (cả ảnh trang PDF) và tự chuyển theo giáo viên; xem lại slide đã chiếu, không xem trước slide chưa chiếu. Ghi chú và đáp án không gửi tới điện thoại.
- Xuất PowerPoint: slide trang PDF thành ảnh toàn trang; slide hoạt động có câu hỏi và đáp án trong ghi chú.
- Máy chủ: bảng `live_assets`, cột slide trong phiên (migration `004_presentation.sql`); khảo sát không tính vào điểm, thống kê, CSV.
- Kiểm thử: E2E `pnpm test:e2e:classpoint` 15 bước (thêm nhập .pptx bằng LibreOffice và bằng cách tự đọc tệp), 8 test nhập PowerPoint, tự kiểm tra `--self-test-pptx` trên Windows (CI); (nhập PDF → AI → 3 điện thoại Pixel 7 → xuất PPTX); 4 test máy chủ mới; tự kiểm tra trên bản cài thêm 7 bước về slide.
- Sửa lỗi: phím mũi tên không chuyển slide sau khi đóng bảng QR/kết quả (tiêu điểm rơi khỏi khung trình chiếu); bấm thêm hoạt động không có tác dụng khi đề còn trống.

### Lớp học trên máy này — không cần máy chủ
- Ứng dụng tự chạy máy chủ lớp học trên laptop giáo viên; học sinh **cùng Wi-Fi** quét QR là vào làm bài. Lần đầu mở ứng dụng có màn hình chọn cách dùng; chế độ máy chủ của trường giữ nguyên.
- CSDL PostgreSQL nhúng (PGlite/WebAssembly) dùng chung migration với máy chủ; toàn bộ test máy chủ đạt trên cả hai CSDL.
- **Mã kích hoạt ngoại tuyến** do chủ sở hữu ký (Ed25519) theo Mã máy; công cụ tạo khóa chủ sở hữu có mật khẩu + cấp mã + nhật ký ngay trong ứng dụng. Không thu hồi được trước hạn (ghi rõ).
- Từ mạng Wi-Fi chỉ dùng được trang/API học sinh; mọi chức năng giáo viên chỉ trên chính laptop.
- Bảng kết nối trong lớp: chọn mạng cho QR, hướng dẫn điểm phát Wi-Fi, nút mở tường lửa Windows (một lần, hỏi quyền UAC).
- Giáo viên tự nhập API key AI của mình (mã hóa, lưu trên máy).
- Mật khẩu Argon2id chuyển sang thư viện WebAssembly `hash-wasm` (tương thích hash cũ), bỏ module gốc `argon2`.
- Kiểm thử: E2E 10 bước (3 điện thoại qua IP mạng), tải 60 học sinh × 8 câu 0 lỗi, tự kiểm tra `--self-test-local-server` trên bản đã cài (CI Windows).
- CI phát hành chỉ cần secret `LICENSE_PUBLIC_KEYS_PEM` (biến `EDU_SERVER_URL` nay là tùy chọn).
- Hướng dẫn giáo viên: `docs/GIAO_VIEN_LOP_HOC.md`.

## 0.1.0 — 17/12/2026 (bản phát hành đầu tiên, chưa thử trên môi trường thật)

### Sau phát hành — CI trên GitHub
- Repo đưa lên GitHub; CI chạy lần đầu. Sửa: khai báo `playwright` + cài Chromium/xmllint; test SCORM 1.2 tương thích libxml2 mới; `verify-win-installer.py` chuẩn hóa đường dẫn 7-Zip trên Windows.
- **Bộ cài đã cài/chạy/gỡ tự động trên Windows Server 2025** (19/19 bước), build gốc trên Windows đạt 23/23 kiểm tra tĩnh.

### Giai đoạn 7 — Hoàn thiện
- **Bộ cài Windows**:
  - Build được NSIS Setup x64 và Portable, kể cả từ Linux (`dist:win-from-linux`, không cần Wine).
  - Biểu tượng ứng dụng riêng.
  - Bộ kiểm tra tĩnh `tests/packaging/verify-win-installer.py`: 23 mục, đạt 23/23.
  - Script cài/chạy/gỡ cài đặt thật trên Windows `windows-install-smoke.ps1`, gắn vào CI.
- **Kiểm thử tải** `tests/load/live-load.mjs` trên máy chủ thật: 60 học sinh × 8 câu, 120 học sinh × 6 câu và 4 lớp × 45 học sinh song song. Cả ba kịch bản 0 lỗi, số liệu khớp, nộp bài p95 ≤ 20 ms.
- **Sửa lỗi giới hạn tốc độ**, phát hiện nhờ kiểm thử tải:
  - Trước đây 120 học sinh chung một IP NAT thì 60 em bị từ chối vào lớp, và vài giáo viên cùng trường có thể chạm trần chung.
  - Nay giới hạn chung tính theo tài khoản đã xác thực (chữ ký JWT được kiểm tra trước). API học sinh có bộ giới hạn riêng.
  - Hai biến cấu hình mới: `RATE_LIMIT_PER_MIN`, `LIVE_JOIN_LIMIT_PER_IP`.
- **Rà soát bảo mật** ([docs/SECURITY.md](docs/SECURITY.md)):
  - `pnpm audit --prod`: 0 lỗ hổng; vá `semver` trong chuỗi build bằng override.
  - Rà SQL, RBAC, header, Electron, log và CSDL: không có API key/mật khẩu dạng rõ.
- E2E SCORM chạy được trên **bản đã đóng gói** (`EDU_E2E_PACKAGED`).
- Tài liệu: SECURITY, LOAD_TEST, WINDOWS_BUILD (cập nhật), danh sách kiểm tra phát hành (DEPLOYMENT §13), mục cài đặt và câu hỏi thường gặp trong USER_GUIDE.

### Giai đoạn 6 — PowerPoint & SCORM
- Đóng gói SCORM 1.2 / 2004 3rd Edition (manifest hợp lệ theo XSD), đã kiểm thử trên Moodle 4.5.
- PowerPoint Add-in Office.js: task pane riêng, manifest do máy chủ sinh. Mới kiểm thử với Office.js giả lập.

### Giai đoạn 5 — Lớp học tương tác
- Trang web học sinh (QR/mã 6 số), WebSocket, chấm tự động + chấm tay, quản lý lớp/học sinh, thống kê, chính sách lưu trữ/xóa dữ liệu.

### Giai đoạn 4 — Tài liệu
- Xuất Word (công thức OMML sửa được), PDF, HTML5; tạo đề theo ma trận nhiều mã đề; thiết kế/trình chiếu slide; xuất PowerPoint.

### Giai đoạn 3 — Học liệu
- Thư viện học liệu, OCR ngoại tuyến (Tesseract vi/en), ảnh → bài toán bằng AI, công cụ Toán (đồ thị, giải phương trình bằng phân số chính xác).

### Giai đoạn 2 — AI
- AI Gateway phía máy chủ (OpenAI + Gemini, dự phòng, hạn mức, ngân sách), soạn giáo án, ngân hàng câu hỏi có bước kiểm tra nhất quán. Mới kiểm thử với máy AI giả lập.

### Giai đoạn 1 — Nền tảng
- Monorepo, máy chủ API (Argon2id, JWT, RBAC, chống brute force), bản quyền tập trung (một Super Admin, dùng thử 7 ngày, giới hạn thiết bị, lease Ed25519 dùng ngoại tuyến), ứng dụng Electron bảo mật, nhật ký kiểm toán.
