# PROJECT STATUS — EDU INTERACTIVE AI ULTIMATE

Cập nhật: 2026-12-17 · Phiên bản: 0.1.0

Chú giải: ✅ Đã kiểm thử thành công (có test tự động/E2E) · 🟢 Đã chạy thử · 🟡 Đã lập trình, chưa kiểm thử đầy đủ · ⛔ Chưa triển khai do thiếu dịch vụ/môi trường · ⬜ Chưa làm

## Tổng quan giai đoạn
| Giai đoạn | Trạng thái |
|---|---|
| 1 – Nền tảng | **Hoàn thành** (trừ bộ cài NSIS — xem dưới) |
| 2 – AI | **Phần lõi hoàn thành** — đã kiểm thử với máy chủ AI giả lập; **chưa kiểm thử với OpenAI/Gemini thật** (không có API key). Tạo đề theo ma trận/trộn đề: làm ở Giai đoạn 4; chấm điểm tự động: làm ở Giai đoạn 5. |
| 3 – Học liệu | **Hoàn thành phần lõi** — thư viện học liệu, OCR ngoại tuyến, ảnh → bài toán (AI, kiểm thử với giả lập), công cụ Toán. Chưa có: OCR PDF scan, nhận dạng chữ viết tay/công thức ngoại tuyến. |
| 4 – Tài liệu | **Hoàn thành phần lõi** — Word (công thức OMML sửa được), PDF, HTML5, tạo đề theo ma trận nhiều mã đề + đáp án, thiết kế & trình chiếu slide, xuất PowerPoint. **Chưa mở thử trong Microsoft Word/PowerPoint** (chỉ kiểm bằng LibreOffice + Chromium). |
| 5 – Lớp học tương tác | **Hoàn thành phần lõi** — trang web học sinh (QR/mã 6 số, không cài đặt), WebSocket thời gian thực, chấm tự động + chấm tay tự luận, quản lý lớp/học sinh, thống kê, chính sách lưu trữ/xóa dữ liệu. Đã kiểm thử E2E với Chromium giả lập điện thoại; **chưa thử trên điện thoại thật qua Wi-Fi trường** và chưa thử tải lớn (40+ học sinh đồng thời). |
| 6 – PowerPoint & SCORM | ⬜ Chưa làm |
| 7 – Hoàn thiện | ⬜ Chưa làm |

## Giai đoạn 1 — chi tiết
| Chức năng | Trạng thái | Bằng chứng |
|---|---|---|
| Monorepo pnpm (apps/*, packages/*), TS strict, ESLint, Vitest | ✅ | `pnpm typecheck`, `pnpm lint`, `pnpm test` sạch |
| PostgreSQL: migration có advisory lock, 11 bảng | ✅ | Test tích hợp chạy trên PostgreSQL 16 thật |
| SQLite cục bộ (sql.js) trong desktop, ghi nguyên tử | ✅ | E2E: mở lại app giữ trạng thái; smoke test bản đóng gói tạo `edu-local.sqlite` |
| Đăng ký/đăng nhập, Argon2id, JWT 15 phút, refresh token xoay vòng + phát hiện tái sử dụng | ✅ | `apps/server/test/auth.test.ts` |
| Chống brute force (khóa theo email/IP), rate limit, validate zod, lỗi không lộ stack | ✅ | auth.test.ts |
| Khóa tài khoản có hiệu lực ngay, không khóa được Super Admin | ✅ | auth.test.ts |
| Chỉ một Super Admin (ràng buộc CSDL), tạo bằng CLI, không API nâng quyền | ✅ | auth.test.ts + chạy CLI (tạo / đã tồn tại / --reset-password) |
| Mã bản quyền (hash-only), trial 7 ngày từ lần kích hoạt đầu, mỗi máy 1 lần dùng thử | ✅ | license.test.ts + E2E |
| Giới hạn thiết bị, gỡ thiết bị (chuyển máy), chặn thiết bị, mã gắn 1 tài khoản | ✅ | license.test.ts |
| Gia hạn, tạm khóa, thu hồi (không mở lại), đổi số thiết bị | ✅ | license.test.ts; E2E thu hồi → app khóa |
| Lease Ed25519, offline ≤ 7 ngày, không vượt hạn bản quyền, phát hiện quay ngược đồng hồ | ✅ | packages/license/test (9 test) + license.test.ts |
| Check-in định kỳ 6h; máy chủ từ chối ⇒ xóa lease cục bộ | ✅ | E2E bước "thu hồi" |
| Nhật ký kiểm toán mọi thao tác quản trị; lịch sử đăng nhập; lịch sử sử dụng | ✅ | license.test.ts, E2E tab Nhật ký |
| Quản lý phiên bản phần mềm + kiểm tra cập nhật (bắt buộc/không bắt buộc) | ✅ (API) / 🟢 (UI) | license.test.ts; UI công bố chạy thử qua E2E tab |
| Trạng thái máy chủ | ✅ | test API + E2E |
| Desktop: Electron bảo mật (sandbox, contextIsolation, CSP, token chỉ ở main, safeStorage) | ✅ | E2E + smoke test xác nhận renderer không có Node |
| Giao diện chính 14 phân hệ, sáng/tối, xanh đậm–trắng–vàng | ✅ | E2E + ảnh `docs/screenshots/` |
| Trang quản trị Super Admin trong desktop (mã, người dùng, nhật ký, phiên bản, trạng thái) | ✅ | E2E: tạo mã qua UI, duyệt mọi tab |
| Phân hệ chưa làm hiển thị trung thực "chưa triển khai", không nút giả | ✅ | E2E |
| Build server (tsup) + desktop (Vite + tsup) | ✅ | `pnpm build` |
| Gói Windows `win-unpacked` + zip (electron-builder) | 🟢 | Đã build trên Linux; nội dung gói đã kiểm tra (không có khóa riêng) |
| Gói Linux `dir` chạy được | ✅ | Smoke test Playwright trên bản đóng gói |
| **Bộ cài NSIS + Portable** | ⛔ | Cần Wine hoạt động hoặc máy Windows. Wine trong môi trường hiện tại crash. Đã có job CI `windows-installer` (chưa chạy). |
| Kiểm tra cài đặt/gỡ cài đặt Windows | ⛔ | Cần máy Windows — checklist trong `docs/WINDOWS_BUILD.md` |

## Giai đoạn 2 — chi tiết
| Chức năng | Trạng thái | Bằng chứng |
|---|---|---|
| `packages/ai-engine`: provider OpenAI (Chat Completions, JSON mode) & Gemini (generateContent), timeout, phân loại lỗi (sai key, hết hạn mức, quá tải…) | ✅ với giả lập · ⛔ chưa gọi API thật | `packages/ai-engine/test` (15 test) dùng fetch giả; không có API key để thử thật |
| AI Gateway: retry backoff + jitter cho lỗi tạm thời, chuyển nhà cung cấp dự phòng | ✅ | ai-engine.test.ts, ai.test.ts |
| API key lưu mã hóa AES-256-GCM, chỉ hiện 4 ký tự cuối, không vào log/nhật ký, không trả cho giáo viên | ✅ | ai.test.ts (kiểm tra CSDL không chứa key thô, response không chứa key) |
| Không có key / chưa đặt `AI_KEYS_ENCRYPTION_KEY` ⇒ báo rõ, không trả kết quả giả | ✅ | ai.test.ts + E2E bước 1 |
| Super Admin: kiểm tra kết nối (liệt kê mô hình), lưu/xóa key, chọn mô hình, nhà cung cấp chính/dự phòng, nhiệt độ, token tối đa | ✅ (với giả lập) | ai.test.ts + E2E |
| Hạn mức yêu cầu/ngày/người, ngân sách tháng (USD), đơn giá theo mô hình, nhật ký token & chi phí ước tính | ✅ | ai.test.ts (vượt hạn mức → 429), E2E bước 7 |
| Chỉ giáo viên có bản quyền hợp lệ mới gọi được AI | ✅ | ai.test.ts |
| Rate limit 10 yêu cầu/phút/người cho API AI | 🟡 | Đã lập trình (express-rate-limit), chưa có test riêng |
| Soạn giáo án (CV 5512): mục tiêu, hoạt động, phiếu học tập, phân hóa, đánh giá, câu hỏi tương tác, mục "giả định của AI"; điều chỉnh bằng AI | ✅ (giả lập) | ai.test.ts, E2E bước 3 |
| Đọc tài liệu nguồn PDF (có lớp chữ)/DOCX/PPTX/TXT ngay trên máy | ✅ | `apps/desktop/test/doc-extract.test.ts` với file mẫu thật trong `tests/fixtures` |
| PDF scan/ảnh làm nguồn | ⬜ | Cần OCR (Giai đoạn 3) |
| Sinh câu hỏi 6 dạng × 4 mức độ, có schema zod chặt + sửa JSON hỏng 1 lần | ✅ (giả lập) | ai-engine.test.ts, ai.test.ts |
| Kiểm tra nhất quán tự động + lượt AI thứ hai tự giải để đối chiếu đáp án; câu lỗi bị bỏ chọn | ✅ | E2E bước 4: mock cố tình trả 1 câu sai đáp án → bị phát hiện, không lưu |
| Ngân hàng câu hỏi cục bộ (SQLite): thêm/sửa/xóa, lọc, KaTeX, xuất/nhập JSON có báo lỗi từng câu | ✅ | content-store.test.ts, E2E bước 5–6 |
| Giáo án lưu cục bộ, mở lại khi ngoại tuyến | ✅ | E2E bước 3 |
| Tạo đề theo ma trận/bảng đặc tả, nhiều mã đề, trộn câu/phương án, chấm tự động, chấm tự luận | ⬜ | Chưa làm — dự kiến làm cùng Giai đoạn 4 (xuất đề Word) |
| Đầu vào hình ảnh cho AI | ⬜ | Giai đoạn 3 (OCR/vision) |
| Đồng bộ ngân hàng câu hỏi lên máy chủ | ⬜ | Hiện chỉ lưu cục bộ + xuất/nhập JSON |

**Điều kiện để AI chạy thật:** đặt `AI_KEYS_ENCRYPTION_KEY` trên máy chủ và Super Admin nhập API key trả phí (OpenAI Platform hoặc Google AI Studio) — xem `docs/DEPLOYMENT.md` §9. Tài khoản ChatGPT/Gemini thông thường không có API key. Chất lượng nội dung với mô hình thật **chưa được đánh giá**; đơn giá mặc định trong cài đặt cần chủ sở hữu cập nhật theo bảng giá hiện hành.

## Giai đoạn 3 — chi tiết
| Chức năng | Trạng thái | Bằng chứng |
|---|---|---|
| Thư viện học liệu cục bộ: thêm nhiều tệp (tài liệu, ảnh, video, âm thanh — danh sách trắng định dạng, chặn .exe/.js…), ≤ 500 MB/tệp, chống trùng theo SHA-256 | ✅ | `apps/desktop/test/library-store.test.ts`, E2E Giai đoạn 3 bước 2 |
| Tìm kiếm toàn văn FTS4 không phân biệt dấu ("tam giac" ra "tam giác"), theo tên/thẻ/chủ đề/nội dung, trích đoạn kết quả; ký tự đặc biệt không phá truy vấn | ✅ | library-store.test.ts, E2E |
| Sửa thông tin (môn, lớp, chủ đề, thẻ, ghi chú), xem/sửa nội dung chữ, mở tệp, mở thư mục, lưu bản sao, xóa có xác nhận | ✅ (sửa/xóa/tìm) · 🟢 (mở tệp/thư mục: gọi `shell` của hệ điều hành, chưa kiểm thử tự động) | E2E + chạy thử |
| Dùng học liệu làm tài liệu nguồn cho Soạn bài giảng AI | ✅ | E2E bước 7 |
| OCR ngoại tuyến (Tesseract 5 WASM, tiếng Việt + tiếng Anh, worker riêng, chặn mọi tải mạng) | ✅ | `apps/desktop/test/ocr.test.ts` (nhận đúng 100% ảnh mẫu, tin cậy 94%), E2E bước 3, **chạy trong bản đóng gói Linux** qua IPC thật |
| Sửa, sao chép, lưu .txt, lưu ảnh + chữ OCR vào thư viện để tìm kiếm | ✅ | E2E bước 3, 6 |
| Ảnh → bài toán bằng AI thị giác (OpenAI `image_url` / Gemini `inlineData`), chỉ chép đề hoặc chép + giải | ✅ với giả lập · ⛔ chưa gọi API thật | ai-engine `image-problem.test.ts`, server `ai.test.ts`, E2E bước 4 |
| Tách **dữ kiện quan sát** (chữ đề / trên hình) và **suy luận** (kèm căn cứ), mục "không đọc rõ" | ✅ | schema + E2E |
| Kiểm tra bằng mã: số liệu trong đề chuẩn hóa không có trong ảnh ⇒ lỗi; lệch OCR cục bộ, LaTeX lỗi, độ tin cậy thấp ⇒ cảnh báo | ✅ | image-problem.test.ts; E2E: mock cố ý thêm góc 37° ⇒ bị phát hiện |
| Ảnh lớn chỉ được nhận sau xác thực + bản quyền (12 MB), ảnh không lưu trên máy chủ, chỉ ghi token/chi phí | ✅ | ai.test.ts (401 trước khi đọc thân, 413, 400 loại ảnh sai) |
| Đưa đề từ ảnh vào ngân hàng câu hỏi (nguồn `photo`) qua trình soạn có kiểm tra | ✅ | E2E bước 5 |
| Công cụ Toán — bộ phân tích biểu thức an toàn (không `eval`), nhân ngầm, ký hiệu Unicode, thông báo lỗi tiếng Việt | ✅ | `packages/math-engine/test` (19 test) |
| Soạn công thức LaTeX: bảng ký hiệu, xem trước KaTeX, báo lỗi cú pháp, chuyển biểu thức → LaTeX, sao chép LaTeX/MathML | ✅ (LaTeX) · 🟡 (MathML: tạo đúng chuẩn, **chưa thử dán vào Word**) | E2E bước 8 |
| Đồ thị tối đa 4 hàm: ngắt tại tiệm cận, khoảng y tự động, nghiệm (cả nghiệm kép), cực trị, giao điểm, bảng giá trị, xuất SVG/PNG | ✅ | math-engine test + E2E bước 9 (kiểm tra tệp PNG/SVG hợp lệ) |
| Giải phương trình bậc hai (Δ / Δ', căn rút gọn, hệ số phân số) và hệ 2–3 ẩn bằng phân số chính xác, có các bước | ✅ | math-engine test + E2E bước 10 |
| PDF dạng scan → OCR | ⬜ | Cần dựng trang PDF thành ảnh; hiện báo rõ "hãy xuất trang thành ảnh rồi Quét ảnh" |
| Chữ viết tay, công thức toán trong OCR ngoại tuyến | ⛔ | Tesseract không hỗ trợ tốt; giao diện ghi rõ giới hạn và hướng sang "Đọc đề bằng AI" |
| Vẽ hình học (dựng hình), xuất OMML | ⬜ | OMML thuộc Giai đoạn 4 |

**Sửa lỗi Giai đoạn 2 phát hiện trong Giai đoạn 3:** desktop chỉ chờ máy chủ 20 giây cho mọi yêu cầu, trong khi AI thật có thể mất vài phút ⇒ yêu cầu `POST /api/ai/*` nay chờ tối đa 10 phút (`api-client.test.ts`). Máy giả lập trả lời tức thì nên E2E Giai đoạn 2 không phát hiện được.

## Giai đoạn 4 — chi tiết
| Chức năng | Trạng thái | Bằng chứng |
|---|---|---|
| `packages/document-export`: mô hình tài liệu chung (tiêu đề, đoạn, công thức, danh sách, bảng, ảnh, ngắt trang) | ✅ | `packages/document-export/test` (22 test) |
| LaTeX → MathML (KaTeX) → **OMML** (phương trình Word gốc, không phải ảnh): phân số, căn, mũ/chỉ số, ∑/∏/∫ có cận (thân dừng trước dấu quan hệ), lim, ngoặc co giãn, trị tuyệt đối, vectơ/góc/gạch trên, hệ phương trình, ma trận, chữ tiếng Việt trong `\text{}` | ✅ (cấu trúc + LibreOffice) · ⛔ **chưa mở trong Microsoft Word** | Test cấu trúc XML; test tự động chuyển DOCX → ODT bằng LibreOffice và kiểm tra từng công thức thành đối tượng công thức (bỏ qua nếu máy không có LibreOffice); ảnh render đã xem |
| Công thức sai cú pháp: giữ dạng chữ màu đỏ + cảnh báo, không làm hỏng tệp | ✅ | test |
| DOCX: A4, lề trên/dưới/phải 2 cm, trái 3 cm, Times New Roman 13, tiếng Việt, chân trang "Trang N", bảng cố định cột, ô tô màu, danh sách đánh số bắt đầu lại, ảnh PNG | ✅ | test + E2E |
| HTML (KaTeX + MathML ẩn) → **PDF** bằng cửa sổ Chromium ẩn (phiên riêng chặn mạng, sandbox, CSP cấm script), cùng khổ/lề với DOCX, chân trang "Trang N/M" | ✅ | E2E: `pdftotext` kiểm tra nội dung; ảnh render đã xem |
| **HTML5** tự chứa (phông KaTeX nhúng dạng data URI, không cần mạng) | ✅ | E2E kiểm tra tệp |
| **Tạo đề theo ma trận** (chương × mức độ × dạng câu, điểm/câu) từ ngân hàng cục bộ; hiển thị số câu sẵn có từng dòng | ✅ | test + E2E |
| Thiếu câu ⇒ báo cụ thể "Phần – dạng – chương – mức độ: cần X, còn Y", không cho tạo | ✅ | test + E2E |
| Kiểm tra nhất quán trước khi tạo (đáp án ngoài phạm vi, phương án trùng, LaTeX lỗi, tổng điểm ≠ 10, câu Đúng/Sai ≠ 4 ý…): lỗi ⇒ chặn tạo đề | ✅ | test; trong lúc viết E2E bộ kiểm tra đã bắt lỗi thật trong dữ liệu mẫu (phương án trùng) |
| Nhiều mã đề (1–24) bằng bộ sinh ngẫu nhiên có hạt giống: cùng hạt giống ⇒ đề y hệt (in lại được) | ✅ | test + E2E (so sánh byte `document.xml`) |
| Trộn câu trong từng phần, trộn phương án A–D (**không trộn** câu có "Cả A và B", "Tất cả…"), tùy chọn trộn ý Đúng/Sai | ✅ | test: đáp án sau trộn luôn trỏ đúng phương án gốc |
| Đề theo cấu trúc 2025 (Phần I trắc nghiệm, II Đúng/Sai, III trả lời ngắn, tự luận…), tiêu đề Sở/Trường, mã đề, "HẾT" | ✅ | E2E + ảnh đã xem |
| Đáp án + hướng dẫn chấm: bảng đáp án từng mã, thang điểm Đúng/Sai 2025 (10/25/50/100%), lời giải chi tiết, thang chấm tự luận, **ma trận đề thực tế** | ✅ | test + E2E |
| Xuất giáo án (CV 5512) ra Word/PDF/HTML5 | ✅ | test + E2E |
| **Thiết kế bài trình chiếu**: 6 bố cục (tiêu đề, mục, nội dung, hai cột, ảnh từ thư viện, câu hỏi trắc nghiệm), 2 giao diện (sáng/tối navy–vàng), công thức KaTeX, ghi chú, sắp xếp/nhân bản/xóa slide, lưu SQLite | ✅ | `apps/desktop/test/slides.test.ts` (9 test) + E2E |
| Tạo slide từ giáo án (chỉ dùng nội dung có sẵn, hướng dẫn GV vào ghi chú) và từ câu trắc nghiệm trong ngân hàng | ✅ | test + E2E |
| **Trình chiếu trong ứng dụng** toàn màn hình: ←/→, PageUp/Down, Space; câu hỏi: lần bấm đầu hiện đáp án | ✅ | E2E + ảnh `18-slides-present-quiz.png` |
| **Xuất PowerPoint (.pptx)**: bố cục đo từ chính HTML xem trước; tiêu đề, đoạn chữ, gạch đầu dòng, khung phương án là **đối tượng PowerPoint sửa được**; đoạn có công thức là **ảnh PNG** (tối đa 2×) kèm **mã LaTeX trong ghi chú** | ✅ (LibreOffice Impress) · ⛔ **chưa mở trong Microsoft PowerPoint** | E2E kiểm tra XML (chữ, `a:buChar`, ảnh, ghi chú); LibreOffice chuyển PPTX → PDF, ảnh đã xem khớp bản xem trước |
| Xuất slide ra PDF (mỗi slide 1 trang 16:9) | ✅ | E2E: `pdfinfo` 960×540 pt, đúng số trang |
| Chạy trong **bản đóng gói** (tài nguyên `resources/export`) | ✅ | Smoke test bản `linux-unpacked`: xuất PPTX + PDF qua IPC thật |

**Giới hạn trung thực của Giai đoạn 4:**
- Công thức trong PowerPoint là ảnh (không sửa được bằng trình soạn phương trình). Thư viện `pptxgenjs` không hỗ trợ phương trình; muốn phương trình PowerPoint gốc cần Add-in Office.js (Giai đoạn 6). Không hỗ trợ MathType (không có giấy phép tích hợp).
- OMML được kiểm tra bằng cấu trúc + LibreOffice 24.2; **chưa mở trong Microsoft Word** (môi trường không có Windows/Office).
- Tạo đề chỉ **chọn và sắp xếp** câu đã có trong ngân hàng, không tự sinh hay sửa câu.
- Câu ghép đôi/điền khuyết có thể đưa vào đề nhưng chưa theo cấu trúc chuẩn 2025 (không có trong cấu trúc 2025).

## Giai đoạn 5 — chi tiết
| Chức năng | Trạng thái | Bằng chứng |
|---|---|---|
| Chấm điểm thuần (`packages/ai-engine/src/grading.ts`): trắc nghiệm, Đúng/Sai thang 2025, trả lời ngắn (số `1,5`=`1.5`=`3/2`, văn bản chuẩn hóa), điền khuyết/ghép đôi theo tỉ lệ, tự luận chờ chấm tay; câu hỏi gửi học sinh không chứa đáp án | ✅ | `packages/ai-engine/test/grading.test.ts` (5 test) |
| CSDL `003_classroom.sql`: lớp, học sinh (mã riêng), phiên, câu hỏi phiên (bản sao), người tham gia (token băm), bài làm; xóa dây chuyền | ✅ | migration chạy trên CSDL dev + test |
| API lớp/học sinh: CRUD, dán danh sách hàng loạt (bỏ STT, cột phụ), cấp lại mã, lưu trữ, giới hạn 100 HS/lớp, chặn `< >`, chỉ chủ sở hữu (404 với người khác), cần bản quyền | ✅ | `apps/server/test/classroom.test.ts` |
| API phiên trực tiếp: tạo từ câu hỏi (từ chối câu không nhất quán), mã 6 số duy nhất giữa phiên mở, mở/đóng/công bố câu, kết thúc, xóa, mời ra, chấm tay, CSV (BOM, chống chèn công thức) | ✅ | test (11 test file classroom) + E2E |
| API học sinh `/api/play/*`: xem phiên theo mã, vào lớp theo mã học sinh (không lộ danh sách) hoặc tên (chống trùng), vào lại = token mới (token cũ mất hiệu lực), nộp/nộp lại khi câu mở, trạng thái không lộ đáp án trước khi công bố | ✅ | test + E2E |
| WebSocket `/ws/live`: xác thực khung đầu (JWT giáo viên + quyền phiên / token học sinh), chỉ gửi thông báo "có thay đổi", đóng 4001 khi token hết hạn, 4004 khi bị mời ra, ping 30 s, trạng thái trực tuyến | ✅ | test (ws thật) + E2E |
| Chính sách lưu trữ: tự kết thúc phiên > 12 giờ, xóa phiên kết thúc > 365 ngày (cấu hình được), nhật ký kiểm toán | ✅ | test |
| `apps/student-web`: trang học sinh di động (React + KaTeX, CSP chặt, cùng origin), 6 dạng câu, kết nối lại + hỏi lại 4 s khi mất WebSocket, giữ phiên khi tải lại trang | ✅ | E2E 2 học sinh (Chromium, Pixel 7), không lỗi console; ảnh `21-student-phone.png` |
| Desktop **Quản lý lớp học và học sinh** | ✅ | E2E + ảnh `19-classes.png` |
| Desktop **Lớp học tương tác trực tiếp**: chọn câu từ ngân hàng, mã + QR, điều khiển câu, phân bố trả lời, bảng bài làm + chấm tự luận, màn hình chiếu, CSV | ✅ | E2E + ảnh `20-live-control.png`, `22-projector.png` |
| `LiveSocket` (main process): token chỉ ở main, tự làm mới token và kết nối lại | ✅ | `apps/desktop/test/live-socket.test.ts` |
| Desktop **Thống kê kết quả**: tổng quan, theo phiên, theo mức độ/dạng câu, theo học sinh, CSV | ✅ | E2E (kiểm tra số liệu 92,3% / 7,7%) + ảnh `23-stats.png` |

**Lỗi phát hiện và đã sửa trong Giai đoạn 5:**
- Học sinh dán cùng lúc có cùng `created_at` (thời điểm giao dịch) ⇒ thứ tự danh sách sai ⇒ dùng `clock_timestamp()`.
- `fetch().text()` bỏ BOM ⇒ CSV bảng điểm mở bằng Excel sai tiếng Việt ⇒ thêm lại BOM khi lưu.
- Màn hình chiếu lặp đề câu ghép đôi khi công bố ⇒ chỉ hiện đáp án.
- Màn hình giáo viên tải lại theo từng sự kiện ⇒ có thể chạm giới hạn 300 yêu cầu/phút/IP khi cả lớp nộp cùng lúc ⇒ gộp sự kiện (≤ 2 lần/giây).

**Giới hạn trung thực của Giai đoạn 5:**
- Chưa thử trên điện thoại thật, mạng Wi-Fi trường, hay tải lớn (40+ học sinh đồng thời). Kiểm thử E2E dùng Chromium giả lập Pixel 7 với 2 học sinh.
- Sự kiện thời gian thực nằm trong bộ nhớ **một** tiến trình máy chủ (không chạy được nhiều instance sau cân bằng tải).
- Học sinh cần mở được địa chỉ máy chủ: phải đặt `PUBLIC_BASE_URL` (LAN hoặc tên miền HTTPS); với `localhost` ứng dụng hiển thị cảnh báo.
- Mã học sinh là "mật khẩu" duy nhất: ai biết mã có thể vào thay; giáo viên cấp lại mã khi bị lộ.
- Chấm trả lời ngắn chỉ so khớp số/văn bản chuẩn hóa (không hiểu biểu thức tương đương như `x=2` và `2`): giáo viên sửa điểm khi cần.
- Câu hỏi phiên là bản sao lúc tạo phiên; chưa có chế độ học sinh tự làm theo tốc độ riêng (chỉ giáo viên điều khiển từng câu).

## Lệnh tái hiện kiểm thử
```bash
pnpm build && pnpm typecheck && pnpm lint && pnpm test   # 150 test / 18 file (cần PostgreSQL, xem README; test LibreOffice tự bỏ qua nếu không có soffice)
# E2E (cần server chạy ở :8787 và Super Admin owner@edu.local / OwnerPass2026 hoặc biến E2E_ADMIN_*):
pnpm test:e2e:desktop                            # Giai đoạn 1: 12 bước
# Giai đoạn 2: server phải chạy với OPENAI_BASE_URL=http://127.0.0.1:8799/v1 và mock:
node tests/e2e/mock-ai-server.mjs 8799 &
pnpm test:e2e:ai                                 # 7 bước
pnpm test:e2e:phase3                             # 11 bước (cùng điều kiện như trên)
pnpm test:e2e:phase4                             # 9 bước: xuất Word/PDF/HTML5, tạo đề, trình chiếu, PowerPoint (pdftotext/pdfinfo dùng nếu có)
pnpm test:e2e:phase5                             # 9 bước: lớp/học sinh, phiên trực tiếp, 2 học sinh Chromium, chấm, CSV, thống kê
# Giới hạn xác thực 50 lần/15 phút/IP: chạy liên tiếp nhiều bộ E2E thì khởi động lại server dev giữa các bộ.
```

## File chính đã tạo
- `packages/shared/src/{schemas,types}.ts` — schema zod, kiểu, danh sách phân hệ
- `packages/license/src/{keys,lease}.ts` — sinh mã, ký/kiểm tra lease
- `packages/database/{migrations/001_foundation.sql, src/*}` — schema & migration
- `apps/server/src/{app,config,index}.ts`, `routes/{auth,licenses,admin,public}.ts`, `services/license-service.ts`, `lib/*`, `scripts/create-super-admin.ts`
- `apps/desktop/electron/{main,preload,api-client,license-guard,local-db,secure-store,device}.ts`
- `apps/desktop/src/{App,main}.tsx`, `pages/*`, `pages/admin/*`, `components/*`
- `tests/e2e/desktop.e2e.cjs`, `.github/workflows/ci.yml`, `docs/*`
- Giai đoạn 3: `packages/math-engine/src/{expr,analysis,fraction,solve}.ts`, `packages/ai-engine/src/image-problem.ts`, `apps/desktop/electron/{library-store,ocr,ocr-worker}.ts`, `apps/desktop/scripts/prepare-ocr.mjs`, `apps/desktop/src/pages/{LibraryPage,ScanPage,MathToolsPage}.tsx`, `apps/desktop/src/components/LibraryPicker.tsx`, `tests/e2e/phase3.e2e.cjs`
- Giai đoạn 4: `packages/document-export/src/{model,omml,docx,html,katex-css,exam,lesson,slides}.ts`, `apps/desktop/electron/{export-service,deck-store,slides-export}.ts`, `apps/desktop/scripts/prepare-export.mjs`, `apps/desktop/src/pages/{ExportPage,SlidesPage}.tsx`, `apps/desktop/src/components/SlideView.tsx`, `tests/e2e/phase4.e2e.cjs`
- Giai đoạn 5: `packages/ai-engine/src/grading.ts`, `packages/database/migrations/003_classroom.sql`, `apps/server/src/routes/{classes,live,stats}.ts`, `apps/server/src/live/{bus,ws-hub,retention}.ts`, `apps/student-web/*`, `apps/desktop/electron/live-socket.ts`, `apps/desktop/src/pages/{ClassesPage,LiveClassPage,StatsPage}.tsx`, `apps/desktop/src/components/BarList.tsx`, `apps/desktop/src/lib/live-types.ts`, `docs/DATA_POLICY.md`, `tests/e2e/phase5.e2e.cjs`
- Giai đoạn 2: `packages/ai-engine/src/*`, `packages/database/migrations/002_ai.sql`, `apps/server/src/{services/ai-service,routes/ai,lib/secret-box,middleware/license}.ts`, `apps/desktop/electron/{doc-extract,content-store}.ts`, `apps/desktop/src/pages/{AiSettingsPage,LessonAiPage,QuestionBankPage}.tsx`, `apps/desktop/src/components/{MathText,LessonPlanView,QuestionView,QuestionEditor,SourceDocPicker}.tsx`, `tests/e2e/{ai.e2e.cjs,mock-ai-server.mjs}` (mock CHỈ dùng kiểm thử)

## Lỗi/hạn chế còn tồn tại
1. Bộ cài NSIS/Portable chưa được tạo (xem trên).
2. Chưa có biểu tượng ứng dụng riêng (`build-resources/icon.ico`).
3. Trên Linux không có keyring: phải đăng nhập lại mỗi lần mở app (có thông báo + nút "Đăng nhập lại"). Windows dùng DPAPI nên không bị.
4. Rate limit và sự kiện lớp học trực tiếp dùng bộ nhớ trong tiến trình — khi chạy nhiều instance server cần store/kênh dùng chung (Redis).
5. Khóa ký trong repo (`apps/desktop/resources/license-public-keys.pem`) là khóa **phát triển**; môi trường sản xuất phải tự sinh khóa và build lại desktop.
6. Chính sách lưu trữ/xóa dữ liệu học sinh: đã áp dụng ở Giai đoạn 5 (docs/DATA_POLICY.md).

7. AI chưa được thử với OpenAI/Gemini thật (thiếu API key) — có thể khác biệt nhỏ về định dạng phản hồi của mô hình mới; lớp sửa JSON + schema sẽ báo lỗi rõ thay vì hiển thị sai.
8. Chấm tự động đã có (Giai đoạn 5); trả lời ngắn chỉ so khớp số/văn bản chuẩn hóa.
9. OCR ngoại tuyến chỉ có tiếng Việt và tiếng Anh; chữ viết tay/công thức cần AI. Bộ cài tăng ~7 MB vì lõi Tesseract + dữ liệu ngôn ngữ.
10. Mở tệp bằng ứng dụng mặc định và chọn tệp qua hộp thoại hệ điều hành chưa kiểm thử tự động (E2E thay hộp thoại bằng đường dẫn cố định).

11. Công thức trong tệp PowerPoint là ảnh (mã LaTeX trong ghi chú); OMML/PPTX chưa được mở trong Microsoft Office thật.
12. Sửa lỗi phát hiện trong Giai đoạn 4: nhật ký `ai_usage` ghi song song nên thứ tự lần thử (chính → dự phòng) có thể đảo ⇒ nay ghi tuần tự (test `ai.test.ts` từng chập chờn vì lỗi này).

## Việc tiếp theo (Giai đoạn 6 – PowerPoint Add-in & SCORM)
1. `apps/powerpoint-addin`: manifest Office.js + task pane riêng (không phải giao diện Electron): chèn câu hỏi/slide từ máy chủ, phương trình gốc PowerPoint nếu API cho phép; hướng dẫn sideload.
2. `packages/scorm`: đóng gói bài giảng/câu hỏi thành SCORM 1.2 (và 2004 nếu kịp) với `imsmanifest.xml` hợp lệ + runtime API (LMSInitialize/LMSSetValue…); kiểm tra bằng LMS thật (vd. Moodle chạy cục bộ) — ghi rõ nếu không có LMS để thử.
3. Thử Giai đoạn 5 trên điện thoại thật / tải 40+ học sinh nếu có điều kiện.
