# PROJECT STATUS — EDU INTERACTIVE AI ULTIMATE

Cập nhật: 2026-12-23 · Phiên bản: 0.2.0 (chưa gắn thẻ phát hành)

Chú giải: ✅ Đã kiểm thử thành công (có test tự động/E2E) · 🟢 Đã chạy thử · 🟡 Đã lập trình, chưa kiểm thử đầy đủ · ⛔ Chưa triển khai do thiếu dịch vụ/môi trường · ⬜ Chưa làm

## Tổng quan giai đoạn
| Giai đoạn | Trạng thái |
|---|---|
| 1 – Nền tảng | **Hoàn thành**. Bộ cài NSIS + Portable đã build và kiểm tra tĩnh ở Giai đoạn 7; đã cài/chạy/gỡ cài đặt tự động trên Windows Server 2025 (CI); **chưa thử tay trên Windows 10/11** |
| 2 – AI | **Phần lõi hoàn thành** — đã kiểm thử với máy chủ AI giả lập; **chưa kiểm thử với OpenAI/Gemini thật** (không có API key). Tạo đề theo ma trận/trộn đề: làm ở Giai đoạn 4; chấm điểm tự động: làm ở Giai đoạn 5. |
| 3 – Học liệu | **Hoàn thành phần lõi** — thư viện học liệu, OCR ngoại tuyến, ảnh → bài toán (AI, kiểm thử với giả lập), công cụ Toán. Chưa có: OCR PDF scan, nhận dạng chữ viết tay/công thức ngoại tuyến. |
| 4 – Tài liệu | **Hoàn thành phần lõi** — Word (công thức OMML sửa được), PDF, HTML5, tạo đề theo ma trận nhiều mã đề + đáp án, thiết kế & trình chiếu slide, xuất PowerPoint. **Chưa mở thử trong Microsoft Word/PowerPoint** (chỉ kiểm bằng LibreOffice + Chromium). |
| 5 – Lớp học tương tác | **Hoàn thành phần lõi** — trang web học sinh (QR/mã 6 số, không cài đặt), WebSocket thời gian thực, chấm tự động + chấm tay tự luận, quản lý lớp/học sinh, thống kê, chính sách lưu trữ/xóa dữ liệu. Đã kiểm thử E2E với Chromium giả lập điện thoại; **chưa thử trên điện thoại thật qua Wi-Fi trường**. Kiểm thử tải 60–180 học sinh đồng thời: đạt (Giai đoạn 7). |
| 6 – PowerPoint & SCORM | **Hoàn thành phần lõi** — gói SCORM 1.2 / 2004 3rd Edition (manifest hợp lệ theo XSD chính thức, **đã kiểm thử trên Moodle 4.5 thật**: điểm vào sổ điểm); PowerPoint Add-in Office.js (manifest XML + task pane riêng do máy chủ phục vụ). **Add-in chưa được thử trong Microsoft PowerPoint thật** (môi trường không có PowerPoint; kiểm thử dùng Office.js giả lập). |
| 7 – Hoàn thiện | **Hoàn thành** — bộ cài Windows (build + kiểm tra tĩnh + cài/chạy/gỡ tự động trên Windows trong CI), biểu tượng, kiểm thử tải (sửa lỗi giới hạn tốc độ), rà soát bảo mật, tài liệu phát hành, hồi quy toàn bộ |
| Bổ sung – Lớp học trên máy này | **Đã lập trình và kiểm thử tự động** — máy chủ lớp học chạy ngay trong ứng dụng (không cần VPS), học sinh cùng Wi-Fi quét QR; mã kích hoạt ngoại tuyến do chủ sở hữu ký. **Chưa thử với điện thoại thật qua Wi-Fi thật**; tường lửa Windows mới thử trên Windows Server trong CI |
| Bổ sung – AI soạn giảng & thiết kế kiểu PowerPoint | **Đã lập trình và kiểm thử tự động** — sửa lỗi "AI soạn bài lỗi" (mô hình bị ngừng → tự chọn mô hình còn dùng được, key Gemini sai, hết hạn mức, phản hồi bị cắt), **AI soạn cả bài trình chiếu tương tác**, **trình soạn giao diện kiểu PowerPoint** (thanh công cụ dạng thẻ, kéo thả hộp chữ/công thức/hình/ảnh, gõ trực tiếp trên slide, hoàn tác), **Mở lớp – QR** từ Trang chủ, **cài PowerPoint Add-in một chạm** + mã ghép nối. **Chưa thử với API key thật; Add-in chưa thử trong Microsoft PowerPoint thật** |
| Bổ sung – Bài giảng tương tác kiểu ClassPoint | **Đã lập trình và kiểm thử tự động** — nhập trực tiếp PowerPoint (.pptx/.ppt) hoặc PDF, slide hoạt động (trắc nghiệm, Đúng/Sai, trả lời ngắn, đám mây từ, bình chọn, trả lời mở), AI tạo câu hỏi từ slide, trình chiếu kèm lớp học (QR, kết quả, công bố đáp án), điện thoại học sinh nhận slide và tự chuyển theo giáo viên. **Chưa thử với điện thoại thật**; nhập .pptx qua Microsoft PowerPoint **chưa thử trên máy có PowerPoint** (CI Windows không có Office) |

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
| **Bộ cài NSIS + Portable** | ✅ build (Linux và Windows) + kiểm tra tĩnh + cài/gỡ trên Windows (CI) | Giai đoạn 7: build từ Linux (`dist:win-from-linux`); `verify-win-installer.py` đạt 23/23 |
| Kiểm tra cài đặt/gỡ cài đặt Windows | ✅ tự động · 🟡 chưa thử tay | `tests/packaging/windows-install-smoke.ps1` trên CI GitHub Actions (run 50246264070, Windows Server 2025): 19/19 bước (cài im lặng, shortcut, Apps & features, app chạy 15 giây không crash, gỡ sạch, Portable). Chưa thao tác giao diện trên Windows 10/11 desktop |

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
- Công thức trong PowerPoint là ảnh (không sửa được bằng trình soạn phương trình). Thư viện `pptxgenjs` không hỗ trợ phương trình; Office.js cũng chưa có API chèn phương trình gốc nên Add-in (Giai đoạn 6) chèn công thức dạng SVG. Không hỗ trợ MathType (không có giấy phép tích hợp).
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

## Giai đoạn 6 — chi tiết
| Chức năng | Trạng thái | Bằng chứng |
|---|---|---|
| `packages/scorm`: `imsmanifest.xml` SCORM 1.2 (`adlcp:masteryscore`) và SCORM 2004 3rd Edition (sequencing: `completionSetByContent`, mục tiêu chính `satisfiedByMeasure`), kèm XSD chính thức trong gói | ✅ | `packages/scorm/test/scorm.test.ts`: xmllint kiểm theo XSD (đã thử làm hỏng manifest ⇒ xmllint báo lỗi) |
| Gói tự chứa: `index.html` (CSP chỉ cho tài nguyên trong gói), slide dựng sẵn từ bài trình chiếu (cùng HTML với bản xem trước), công thức KaTeX + phông nhúng, ảnh slide, câu hỏi biên dịch sẵn; tự luận bị loại kèm cảnh báo | ✅ | test |
| Trình phát SCO (`assets/player.js`): tìm API LMS (cha/opener), xem slide, làm bài 5 dạng câu (chấm giống `grading.ts`), lưu tiến độ `suspend_data`/`location`, tiếp tục học, làm lại, xem lại; 1.2: `lesson_status`, `score.*`, `session_time` HHHH:MM:SS.SS, `interactions`; 2004: `completion_status`, `success_status`, `score.scaled`, `session_time` ISO 8601; mở ngoài LMS ⇒ báo "kết quả KHÔNG được ghi" | ✅ | test Chromium + LMS giả lập trong test (kiểm tra từ vựng phần tử dữ liệu) |
| **Kiểm thử trên LMS thật: Moodle 4.5 (MOODLE_405_STABLE) + PostgreSQL**: Moodle tự phân tích manifest, tạo hoạt động (1.2 và 2004), học sinh đăng nhập, xem slide, làm bài, Moodle lưu trạng thái/điểm/thời gian/từng câu, sổ điểm = 50 | ✅ | `tests/e2e/scorm-moodle.e2e.cjs` + `tests/e2e/moodle/*.php`; ảnh `24-scorm-moodle-12.png`, `24-scorm-moodle-2004.png` |
| Desktop **Xuất bài giảng eLearning/SCORM**: chọn bài trình chiếu + câu từ ngân hàng (chỉ dạng chấm tự động), điểm từng câu, thứ tự, % đạt, hiện đáp án, làm lại, chọn chuẩn 1.2/2004; cảnh báo đáp án nằm trong gói | ✅ | `tests/e2e/phase6-scorm.e2e.cjs` (gói tạo từ giao diện Desktop được đưa thẳng lên Moodle) + ảnh `25-scorm-export.png` |
| `apps/powerpoint-addin`: task pane Office.js riêng (React, không phải giao diện Electron), Office.js nạp từ CDN Microsoft; đăng nhập giáo viên (token chỉ trong bộ nhớ), danh sách phiên đang mở, mở/ngừng/công bố câu, số đã trả lời cập nhật qua WebSocket | ✅ (giả lập Office) | `tests/e2e/addin.e2e.cjs` trên máy chủ thật, Office.js giả lập |
| Chèn slide "Vào lớp" (PNG mã + QR) — `setSelectedDataAsync` Image; thêm câu hỏi thành slide với hộp chữ sửa được (PowerPointApi 1.4), công thức chuyển sang chữ Unicode, không kèm đáp án; chèn công thức LaTeX → SVG (MathJax, glyph dạng path) qua `CoercionType.XmlSvg` | ✅ (giả lập Office) | E2E (kiểm tra lệnh Office.js được gọi, dữ liệu PNG/SVG) + `apps/powerpoint-addin/test/content.test.ts`; ảnh `26-addin-taskpane.png`, `27-addin-formula.png` |
| Kiểm tra requirement set (PowerPointApi 1.4, ImageCoercion 1.1/1.2): bản PowerPoint thiếu ⇒ báo và tắt chức năng; mở ngoài Office ⇒ cảnh báo | ✅ (giả lập Office) | E2E |
| Máy chủ: `/addin/` (CSP cho `appsforoffice.microsoft.com`, `frame-ancestors` cho Office trên web, bỏ `X-Frame-Options` chỉ ở `/addin`), `/addin/manifest.xml` sinh từ `PUBLIC_BASE_URL` (409 nếu không phải HTTPS) | ✅ | `apps/server/test/addin.test.ts` |
| Manifest add-in: XML hợp lệ cú pháp, đúng thứ tự phần tử theo tài liệu Microsoft, mọi `resid` có khai báo, URL HTTPS cùng miền | 🟡 | test; **chưa kiểm bằng XSD/công cụ chính thức** (`office-addin-manifest validate` gọi dịch vụ Microsoft — môi trường không có mạng tới đó; không tìm được XSD chính thức tải được) |
| Desktop: hướng dẫn cài add-in (đường dẫn manifest, sideload Windows/web, Microsoft 365) trong trang Lớp học tương tác | 🟢 | typecheck/E2E trang không lỗi |

**Lỗi phát hiện và đã sửa trong Giai đoạn 6:**
- Thứ tự phần tử `imsss:sequencing` sai (deliveryControls trước objectives) ⇒ phát hiện khi đối chiếu XSD, sửa đúng thứ tự.
- `import.meta.url` không có trong bản gộp CJS của Electron ⇒ đường dẫn tài nguyên SCORM tính khi gọi + chép `assets/`, `schemas/` vào `export-dist/scorm`.
- `resolveAddinDir` tính sai thư mục khi nằm trong `src/routes` ⇒ chuyển về `app.ts`.
- SCORM 1.2: Moodle không lưu `session_time` (chỉ ghi) mà cộng dồn vào `cmi.core.total_time` ⇒ kiểm thử đọc đúng phần tử.

**Giới hạn trung thực của Giai đoạn 6:**
- **PowerPoint Add-in chưa chạy trong Microsoft PowerPoint thật** (Windows/Mac/web): chỉ kiểm thử với Office.js giả lập ghi lại lệnh. Hiển thị thực tế (vị trí ảnh, cỡ chữ, chọn slide sau `goToByIdAsync`) cần thử trên PowerPoint thật.
- Add-in bắt buộc HTTPS có chứng chỉ hợp lệ và cần mạng tới `appsforoffice.microsoft.com` (Office.js không được phép tự đóng gói).
- Công thức trong add-in chèn dạng ảnh SVG (không phải phương trình gốc PowerPoint — Office.js chưa có API chèn phương trình); câu hỏi thêm thành slide dùng chữ Unicode gần đúng cho công thức.
- Kích thước slide giả định 16:9 (960×540 pt) vì PowerPointApi 1.4 không đọc được kích thước slide.
- Gói SCORM chấm trên trình duyệt học sinh: đáp án nằm trong mã gói (đã cảnh báo trong giao diện) — không dùng cho thi cử cần bảo mật.
- Mới thử trên Moodle 4.5; chưa thử Canvas, Blackboard, SCORM Cloud. Moodle chỉ hỗ trợ một phần SCORM 2004 (gói có một SCO, không dùng sequencing phức tạp nên chạy được).

## Giai đoạn 7 — chi tiết
| Chức năng | Trạng thái | Bằng chứng |
|---|---|---|
| Biểu tượng ứng dụng (`build-resources/icon.ico` 16–256 px, `icon.png` 512 px) cho EXE, bộ cài, trình gỡ, Linux | ✅ | `verify-win-installer.py` đọc nhóm biểu tượng trong EXE: có 16/32/48/256 |
| Build NSIS Setup x64 + Portable **từ Linux** không cần Wine (`apps/desktop/scripts/dist-win-linux.cjs`: trích trình gỡ bằng `UninstallerReader` JS của electron-builder) | ✅ | `apps/desktop/release/…-Setup-x64.exe` (≈129 MB), `…-portable.exe` (≈118 MB) |
| Kiểm tra tĩnh bộ cài: NSIS-3 Unicode, trình gỡ hợp lệ, gói x64, PE x64, thông tin phiên bản, biểu tượng, đủ tài nguyên, chỉ có khóa **công khai**, không có khóa riêng/.env/TS/source map | ✅ | `pnpm test:packaging:win`: **23/23 PASS** |
| Cài/chạy/gỡ cài đặt im lặng + Portable trên Windows | ✅ | CI GitHub Actions (run 50246264070, Windows Server 2025): 19/19 bước đạt |
| Bản đóng gói (`linux-unpacked`, cùng cách tìm tài nguyên qua `process.resourcesPath` như bản Windows) chạy E2E SCORM + Moodle thật | ✅ | `EDU_E2E_PACKAGED=…/edu-interactive pnpm test:e2e:phase6`: 9/9 bước |
| **Kiểm thử tải** lớp học trực tiếp trên máy chủ thật (REST + WebSocket): 60 HS × 8 câu; 120 HS × 6 câu; 4 lớp × 45 HS song song | ✅ | `tests/load/live-load.mjs`: 0 lỗi, số bài/số đúng khớp tuyệt đối, nộp bài p95 8–20 ms, thông báo WS p95 57–112 ms, RSS ≤ 161 MB — [docs/LOAD_TEST.md](docs/LOAD_TEST.md) |
| **Sửa lỗi** giới hạn tốc độ (phát hiện nhờ kiểm thử tải): 120 HS chung IP ⇒ 60 em bị 429; giới hạn chung theo IP tính cả giáo viên đã đăng nhập. Nay: theo tài khoản khi JWT hợp lệ, theo IP khi chưa/giả mạo; `/api/play/*` có giới hạn riêng; cấu hình `RATE_LIMIT_PER_MIN`, `LIVE_JOIN_LIMIT_PER_IP` | ✅ | `apps/server/test/ratelimit.test.ts` (3 test: tách theo tài khoản, token giả không lách được, học sinh không bị giới hạn chung) + chạy lại tải 120 HS: 0 lỗi |
| Rà soát bảo mật: `pnpm audit --prod` 0 lỗ hổng; vá `semver` (override); SQL tham số hóa; RBAC; header; Electron; log + `pg_dump` không chứa API key/mật khẩu | ✅ | [docs/SECURITY.md](docs/SECURITY.md) |
| CI: job `test` (Ubuntu) + `windows-installer` (build gốc Windows, 23 kiểm tra tĩnh, cài/gỡ thật) | ✅ | Đều đạt trên GitHub Actions sau khi sửa 3 lỗi chỉ lộ ra trên CI (xem dưới) |
| Tài liệu phát hành: CHANGELOG, SECURITY, LOAD_TEST, WINDOWS_BUILD, DEPLOYMENT §13 (danh sách kiểm tra phát hành), USER_GUIDE (cài đặt, câu hỏi thường gặp), README | ✅ | — |
| Hồi quy toàn bộ | ✅ | build/typecheck/lint sạch; **169/169** test (22 tệp); E2E desktop 12, ai 7, phase3 11, phase4 9, phase5 9, phase6 13 (4 Desktop + 9 Moodle), addin 8: tất cả đạt |

**Lỗi phát hiện và đã sửa trong Giai đoạn 7:**
- Chỉ lộ ra trên CI GitHub Actions: (1) test SCORM dùng `playwright` vốn chỉ cài sẵn toàn máy trong môi trường phát triển ⇒ khai báo devDependency + CI cài Chromium/xmllint; (2) libxml2 mới (Ubuntu 24.04) từ chối hai lỗi trong lược đồ IMS SCORM 1.2 chính thức ⇒ test sửa bản sao tạm `ims_xml.xsd`, không nhập `imsmd` (gói vẫn chứa lược đồ gốc); (3) 7-Zip trên Windows liệt kê đường dẫn bằng `\` ⇒ chuẩn hóa trong `verify-win-installer.py`.
- Giới hạn tốc độ quá chặt với trường dùng chung IP NAT (xem bảng).
- electron-builder dừng sau khi tạo bộ cài vì cấu hình publish (`Cannot read properties of null (reading 'channel')`) ⇒ đặt `publish: null`, vì ứng dụng kiểm tra cập nhật qua API máy chủ, không dùng electron-updater.
- `verify-win-installer.py` chỉ tìm `7z` trong PATH và đọc đầu ra theo bảng mã hệ thống ⇒ thêm đường dẫn 7-Zip mặc định của Windows và đọc UTF-8 (để chạy được trên CI Windows).

## Bổ sung — Lớp học trên máy này (0.2.0)
Giáo viên không cần máy chủ: ứng dụng tự chạy toàn bộ máy chủ lớp học (API + trang học sinh `/join` + WebSocket) trên laptop.

| Chức năng | Trạng thái | Bằng chứng |
|---|---|---|
| CSDL PostgreSQL nhúng (PGlite, WebAssembly) dùng **nguyên** migration và câu SQL của máy chủ; bộ chuyển đổi tương thích `pg` (khóa độc quyền cho transaction) | ✅ | **Toàn bộ 56 test máy chủ (9 tệp) chạy đạt trên PGlite** (`TEST_DB_DRIVER=pglite pnpm vitest run apps/server`) và vẫn đạt trên PostgreSQL thật |
| Mật khẩu Argon2id chuyển sang `hash-wasm` (WebAssembly, không cần module gốc trong Electron/Windows); **tương thích hai chiều** với hash cũ | ✅ | `password.test.ts` (hash do argon2 gốc tạo vẫn đăng nhập được); E2E đăng nhập CSDL phát triển cũ: đạt |
| Máy chủ nhúng `startLocalServer` (`apps/server/src/local/`): nghe trên mọi card mạng, cổng 8787 (bận ⇒ cổng kế tiếp), QR dùng IP Wi-Fi (ưu tiên Wi-Fi > điểm phát của laptop > dây mạng, bỏ card ảo), dữ liệu lưu đĩa | ✅ | `local-server.test.ts` (3 test) |
| **Từ mạng LAN chỉ dùng được API học sinh** (`/join`, `/api/play/*`, `/api/health`, WebSocket học sinh); đăng nhập/quản lý lớp/AI/cài đặt chỉ từ 127.0.0.1; không có Super Admin, tắt tự đăng ký, không mount API bản quyền/quản trị | ✅ | test + E2E: gọi API giáo viên qua IP mạng ⇒ 403 `teacher_only` |
| Mã kích hoạt ngoại tuyến `EDU1.…` (lease Ed25519 gắn Mã máy 80 bit, hạn dùng = hạn bản quyền); khóa chủ sở hữu mã hóa bằng mật khẩu (scrypt N=2^17 + AES-256-GCM); công cụ cấp mã + nhật ký trong ứng dụng | ✅ | `packages/license/test/offline.test.ts` (5 test: máy khác, khóa lạ, sửa nội dung, hết hạn, sai mật khẩu, tệp bị sửa) |
| Giao diện: chọn cách dùng, kích hoạt (Mã máy + dán mã), tự khởi động lớp + tự đăng nhập, bảng Wi-Fi/QR trong lớp học (chọn mạng, hướng dẫn điểm phát), nút mở tường lửa Windows (UAC), Cài đặt AI do giáo viên tự nhập key, trang bản quyền cục bộ | ✅ | E2E `tests/e2e/local-classroom.e2e.cjs` **10/10 bước**: chủ sở hữu tạo khóa → bản cài chưa nhúng khóa từ chối mã → bản có khóa nhận mã → 3 "điện thoại" Pixel 7 vào lớp qua `http://<IP mạng>:<cổng>/join` → trả lời → giáo viên thấy 3/3 → công bố → API giáo viên bị chặn từ mạng → mở lại ứng dụng dữ liệu còn |
| Kiểm thử tải trên máy chủ nhúng | ✅ | `pnpm test:load:local`: 45 HS × 8 câu và **60 HS × 8 câu: 0 lỗi**, số liệu khớp, thông báo WS p95 124 ms, nộp bài p95 8 ms, RSS ≈ 0,5–0,6 GB |
| Bộ cài chứa `resources/{pglite,migrations,student-web}`; tự kiểm tra `--self-test-local-server` chạy bằng đúng tệp đã đóng gói | ✅ (Linux) · CI Windows | `verify-win-installer.py`: thêm 7 mục, **0 lỗi**; bản đóng gói `linux-unpacked`: tự kiểm tra **10/10 bước**. CI Windows: chạy tự kiểm tra trên bản đã cài + thêm quy tắc tường lửa (`--self-test-firewall`) |
| Hồi quy chế độ máy chủ | ✅ | 179 test (25 tệp); E2E desktop 12, ai 7, phase3 11, phase4 9, phase5 9, phase6 4, addin 8: tất cả đạt; tải máy chủ thật 40 HS: 0 lỗi |

**Lỗi phát hiện nhờ E2E (đã xử lý):** WebSocket của trình duyệt kiểm thử đi qua proxy HTTP của môi trường phát triển nên bị 403; điện thoại thật không có proxy này ⇒ E2E chạy Chromium không dùng proxy (máy chủ không cần sửa, đã đối chứng bằng client WebSocket trực tiếp).

**Giới hạn (nói rõ với người dùng trong ứng dụng và `docs/GIAO_VIEN_LOP_HOC.md`):** học sinh phải cùng mạng với laptop; Wi-Fi bật "cách ly thiết bị" thì phải dùng điểm phát Wi-Fi; mã ngoại tuyến không thu hồi được trước hạn; HTTP (không mã hóa) trong mạng nội bộ; không có PowerPoint Add-in ở chế độ này; AI vẫn cần Internet + API key của giáo viên.

## Bổ sung — AI soạn giảng & thiết kế kiểu PowerPoint (0.2.0, 23/12/2026)
Yêu cầu: "Soạn bằng AI lỗi; chưa có lệnh tạo Add-in; chưa thiết kế trực tiếp giống PowerPoint; chưa tạo QR ngay trên ứng dụng; muốn giống ClassPoint AI".

| Chức năng | Trạng thái | Bằng chứng |
|---|---|---|
| **Sửa "AI soạn bài lỗi"**: mô hình mặc định `gemini-2.5-flash` đã bị Google ngừng (lịch ngừng 10/2026) ⇒ khi gặp lỗi "không tìm thấy mô hình" tự liệt kê mô hình của key, chọn mô hình flash mới nhất còn dùng được, ghi nhật ký `ai.model.auto` rồi chạy lại; nút "Tự chọn" mô hình; lưu key tự chọn mô hình | ✅ (giả lập) · ⛔ chưa thử key thật | `packages/ai-engine/test/models-errors.test.ts`, `apps/server/test/ai-heal.test.ts` |
| Nhận đúng lỗi Gemini: key sai trả HTTP 400 `API_KEY_INVALID` (trước đây báo "yêu cầu không hợp lệ"), 429 theo phút (chờ đúng `retryDelay` rồi thử lại) / theo ngày (báo hết hạn mức), phản hồi bị cắt do giới hạn token (tự tăng gấp đôi một lần, mặc định 16 000 token) | ✅ | như trên (tin nhắn lỗi tiếng Việt kèm "Chi tiết" và nút "Mở Cài đặt AI") |
| Chỉ có key Gemini mà nhà cung cấp chính là OpenAI ⇒ tự dùng Gemini (và ngược lại) | ✅ | ai-heal.test.ts |
| **AI soạn bài trình chiếu tương tác** (`POST /api/ai/deck`): chủ đề hoặc giáo án đã lưu → slide tiêu đề/nội dung/hai cột + hoạt động (đám mây từ, trắc nghiệm, Đúng/Sai, trả lời ngắn, điền khuyết, ghép đôi, bình chọn, trả lời mở) theo thứ tự giáo viên chọn; kiểm tra nhất quán + AI giải độc lập để đối chiếu đáp án; slide nghi sai ghi "⚠ CẦN KIỂM TRA" trong ghi chú | ✅ (AI giả lập) | `ai-heal.test.ts` (đánh dấu đúng slide 5, từ chối 99 slide), `packages/document-export/test/deck-from-ai.test.ts`, E2E bước "AI soạn bài trình chiếu" |
| **Trình soạn kiểu PowerPoint** (`apps/desktop/src/components/editor/*`): thanh công cụ thẻ Trang đầu/Chèn/Thiết kế/Tương tác/AI/Trình chiếu; danh sách slide kéo thả sắp xếp; slide soạn trực tiếp: chọn, kéo, đổi cỡ 8 điểm, đường gióng giữa/mép, bấm đúp gõ chữ ngay trên slide (cả tiêu đề/nội dung theo bố cục); hộp chữ có công thức LaTeX, 7 loại hình, ảnh từ máy / thư viện / dán từ bộ nhớ tạm; màu chữ/nền/viền, cỡ chữ, đậm/nghiêng/gạch chân, căn lề; lên trên/xuống dưới; hoàn tác/làm lại (100 bước), Ctrl+Z/Y/S/C/V/D, Delete, mũi tên, F5; bố cục "Trống"; ghi chú người trình bày | ✅ | E2E: gõ tiêu đề trên slide, chèn công thức (KaTeX hiện trên slide), kéo hộp chữ (toạ độ đổi), ngôi sao có chữ, hoàn tác 2 bước + làm lại 2 bước, ảnh PNG từ máy, lưu; ảnh `docs/screenshots/45-editor-powerpoint.png` |
| Xuất PowerPoint phần tử tự do thành **đối tượng PowerPoint thật** (hộp chữ sửa được, hình `star5`/`rect`/…, ảnh), chữ có công thức → ảnh + LaTeX trong ghi chú; ảnh phần tử cũng có trong PDF, gói SCORM, điện thoại học sinh | ✅ | E2E kiểm XML `slide3.xml` (`prst="star5"`, `<a:t>Nhớ!</a:t>`, `<p:pic>`) ; `slides.test.ts` |
| **QR ngay trên ứng dụng**: Trang chủ có 4 lối vào (AI soạn bài trình chiếu, Thiết kế, Nhập PowerPoint/PDF, **Mở lớp – QR**); "Mở lớp – QR" chọn bài → lớp mở và QR hiện ngay; nút "QR vào lớp" trong trình soạn; "Dạy – QR" ở danh sách bài | ✅ | E2E: Trang chủ → Mở lớp – QR → điện thoại vào lớp thấy "Slide 1/8"; ảnh `46-home-qr.png` |
| **Cài PowerPoint Add-in một chạm** (chế độ Lớp học trên máy này, Windows): máy chủ nhúng mở cổng HTTPS **chỉ trên 127.0.0.1/::1** (cổng 47873); chứng chỉ `localhost` do một CA riêng của máy ký — CA bị giới hạn tên `localhost` (Name Constraints) và **khóa riêng của CA bị hủy ngay sau khi ký**; manifest đăng ký vào `HKCU\Software\Microsoft\Office\16.0\WEF\Developer` (không cần quyền quản trị); CA thêm vào kho tin cậy của tài khoản người dùng bằng `certutil -user` (Windows hiện hộp thoại xác nhận); nút Gỡ Add-in | ✅ logic (registry/certutil giả lập) · CI Windows: reg.exe thật · ⛔ **chưa thử trong PowerPoint thật** | `apps/desktop/test/addin-install.test.ts` (3 test), `apps/server/test/local-addin.test.ts` (3 test: chứng chỉ, mã ghép nối, cổng HTTPS không lộ ra mạng LAN), `--self-test-addin` (Electron/BoringSSL tin cậy chuỗi chứng chỉ, task pane HTTP 200, ghép nối, reg.exe); E2E bước Add-in |
| **Mã ghép nối 6 số** cho Add-in (`POST /api/auth/pair`, chỉ chế độ máy này): dùng một lần, hết hạn 10 phút, sai 5 lần thì hủy, ghi `login_events`; Add-in mở từ https://localhost tự hiện ô nhập mã | ✅ | local-addin.test.ts; E2E: task pane (Office.js giả lập) nhập mã sai bị từ chối, mã đúng → thấy phiên đang mở |
| Hồi quy | ✅ | 218 test / 33 tệp; E2E `classpoint` 20 bước, `local`, `desktop`, `ai`, `phase3`, `phase4`, `phase5`, `phase6`, `addin` đều đạt |
| Bản cài Windows thật (CI run 51263805160, Windows Server 2025) | ✅ | `--self-test-addin` 8/8: chứng chỉ, cổng HTTPS, task pane từ bản cài, ghép nối, **reg.exe ghi/gỡ manifest thật**, certutil tra cứu kho người dùng. Bước tin cậy chứng chỉ (hộp thoại Windows) không chạy trong CI |

**Lỗi phát hiện khi làm (đã sửa):** (1) chứng chỉ tự ký không phải CA bị Electron/Chromium (BoringSSL) từ chối làm gốc tin cậy ⇒ đổi sang CA riêng + chứng chỉ localhost; (2) BoringSSL không hỗ trợ ràng buộc tên kiểu địa chỉ IP ⇒ chỉ giới hạn tên miền `localhost`; (3) slide ảnh (nhập từ PowerPoint) mất ô Tiêu đề trong trình soạn mới.

**Giới hạn còn lại:** Add-in cần ứng dụng EDU đang mở; chưa có xoay phần tử, nhóm phần tử, bảng, hiệu ứng chuyển slide; chữ trong hộp chữ dùng phông Arial; cài một chạm chỉ trên Windows (máy khác dùng tệp manifest với PowerPoint trên web — cần HTTPS công khai).

## Bổ sung — Bài giảng tương tác kiểu ClassPoint (0.2.0)
Giáo viên chiếu bài giảng, xen slide hoạt động; học sinh quét QR một lần, điện thoại nhận slide đang chiếu và trả lời ở slide hoạt động. Chạy ở cả chế độ "Lớp học trên máy này" và máy chủ của trường.

| Chức năng | Trạng thái | Bằng chứng |
|---|---|---|
| Hoạt động khảo sát không chấm điểm: bình chọn, đám mây từ (1–3 từ, gộp chữ hoa/thường/dấu câu, mỗi học sinh tính một lần), trả lời mở; không tính vào điểm, thống kê, CSV | ✅ | `packages/ai-engine/test/activities.test.ts` (4 test); `apps/server/test/presentation.test.ts` |
| Phiên gắn bài trình chiếu: slide lưu trong phiên đã **lọc ghi chú và đáp án**; giáo viên chuyển slide qua WebSocket; học sinh xem lại slide đã chiếu, **không xem trước** slide chưa chiếu (404); ảnh slide lưu trong bảng `live_assets` (kiểm tra chữ ký tệp PNG/JPEG/WebP, ≤ 6 MB/ảnh, ≤ 300 ảnh/120 MB mỗi phiên), chỉ học sinh của phiên tải được | ✅ | `presentation.test.ts` 4 test, đạt trên PostgreSQL thật và PGlite; toàn bộ 60 test máy chủ đạt |
| Nhập bài giảng PDF (vẽ từng trang trong ứng dụng bằng `unpdf`, ≤ 200 trang, ảnh JPEG 1920×1080) + giữ chữ của trang cho AI | ✅ | E2E bước 3 (PDF 3 trang tạo bằng mã, kiểm tra ảnh ≥ 1900 px và chữ trang) |
| **Nhập trực tiếp PowerPoint** (`apps/desktop/electron/pptx-import.ts`): đọc .pptx (thứ tự slide, slide ẩn, tiêu đề/phụ đề, gạch đầu dòng, bảng, ghi chú, ảnh); chuyển sang PDF bằng Microsoft PowerPoint (PowerShell/COM, chỉ đọc, không hiện cửa sổ) → LibreOffice → không có cả hai thì dựng slide từ chữ + ảnh + ghi chú (báo rõ bố cục gốc không giữ được); ghép chữ + ghi chú của tệp với từng trang (bỏ slide ẩn) | ✅ đọc tệp, LibreOffice, tự đọc tệp · 🟡 PowerPoint | `pptx-import.test.ts` 8 test (tệp .pptx thật tạo bằng pptxgenjs; LibreOffice ra PDF 3 trang, bỏ slide ẩn); E2E bước 14–15 trên ứng dụng thật; `--self-test-pptx` 6 bước. **Đường PowerPoint/COM chưa chạy trên máy có PowerPoint**; CI Windows chỉ kiểm được nhánh "máy không có PowerPoint" |
| Soạn slide hoạt động; AI tạo câu hỏi từ slide dùng lại bước kiểm chứng: câu sai đáp án bị khóa, không chèn được | ✅ (AI giả lập) | E2E bước 4–5; **chưa thử với OpenAI/Gemini thật** |
| Trình chiếu + lớp học: mở lớp, QR toàn màn hình, phím tắt B/R/A/Q, đếm học sinh trả lời, biểu đồ, đám mây từ, ẩn câu trả lời (ghi nhật ký `live.response_delete`), kết thúc lớp | ✅ | E2E bước 6–12 với 3 "điện thoại" Pixel 7 qua IP mạng của máy |
| Trang học sinh: nhận slide (cả ảnh trang PDF), tự chuyển theo giáo viên, nút Slide trước/sau, giao diện bình chọn, đám mây từ, trả lời mở | ✅ | E2E bước 7–11; ảnh `docs/screenshots/38,41-*.png` |
| Xuất PowerPoint: slide trang PDF là ảnh toàn trang; slide hoạt động có câu hỏi, đáp án lấy từ hoạt động hiện tại vào ghi chú | ✅ | E2E bước 13 (6 slide, ≥ 3 ảnh, có "Đáp án: A" trong ghi chú) |
| Tự kiểm tra trên bản cài (`--self-test-local-server`): thêm 7 bước về slide (tạo phiên có slide, tải ảnh, điện thoại nhận slide + ảnh, chặn xem trước, theo slide, gửi đám mây từ) | ✅ (Linux) · CI Windows | Chạy từ mã nguồn: **17/17 bước** |
| Hồi quy | ✅ | 187 test (27 tệp); E2E desktop, ai, phase3, phase4 (cập nhật theo giao diện trình chiếu mới), phase5, phase6, addin, local: tất cả đạt |

**Lỗi phát hiện nhờ E2E (đã sửa):** (1) sau khi đóng bảng QR/kết quả, phím mũi tên không chuyển slide vì tiêu điểm rơi khỏi khung trình chiếu ⇒ nghe phím ở cửa sổ; (2) bấm "thêm hoạt động" không có tác dụng vì bản nháp có đề trống bị kiểm tra quá sớm ⇒ chỉ kiểm tra khi lưu; (3) ghi chú đáp án của câu soạn tay bị trống khi xuất PowerPoint ⇒ lấy đáp án từ hoạt động lúc xuất; (4) dòng "Học sinh trả lời trên điện thoại" đè lên số trang.

**Giới hạn:** hiệu ứng động, video, âm thanh của PowerPoint không chuyển sang; tệp có mật khẩu phải bỏ mật khẩu trước; slide nhập từ PowerPoint/PDF là ảnh nên không sửa chữ trên trang được (thêm slide mới thì được); chưa có hoạt động vẽ/ghim trên ảnh như ClassPoint; chưa thử điện thoại thật.

## Lệnh tái hiện kiểm thử
```bash
pnpm build && pnpm typecheck && pnpm lint && pnpm test   # 169 test / 22 file (test SCORM cần xmllint + Chromium của Playwright) (cần PostgreSQL, xem README; test LibreOffice tự bỏ qua nếu không có soffice)
# E2E (cần server chạy ở :8787 và Super Admin owner@edu.local / OwnerPass2026 hoặc biến E2E_ADMIN_*):
pnpm test:e2e:desktop                            # Giai đoạn 1: 12 bước
# Giai đoạn 2: server phải chạy với OPENAI_BASE_URL=http://127.0.0.1:8799/v1 và mock:
node tests/e2e/mock-ai-server.mjs 8799 &
pnpm test:e2e:ai                                 # 7 bước
pnpm test:e2e:phase3                             # 11 bước (cùng điều kiện như trên)
pnpm test:e2e:phase4                             # 9 bước: xuất Word/PDF/HTML5, tạo đề, trình chiếu, PowerPoint (pdftotext/pdfinfo dùng nếu có)
pnpm test:e2e:phase5                             # 9 bước: lớp/học sinh, phiên trực tiếp, 2 học sinh Chromium, chấm, CSV, thống kê
pnpm test:e2e:phase6                             # 4 bước Desktop → gói SCORM 1.2/2004 + XSD; thêm 9 bước Moodle nếu đặt MOODLE_URL, MOODLE_DIR
pnpm test:e2e:addin                              # 8 bước task pane PowerPoint (Office.js GIẢ LẬP)
# Moodle cục bộ (xem docs/DEPLOYMENT.md mục 11): php admin/cli/install.php ... && php -S 127.0.0.1:8090
pnpm test:load -- --students 60 --questions 8   # Giai đoạn 7: kiểm thử tải trên máy chủ đang chạy
pnpm --filter @edu/desktop dist:win-from-linux && pnpm test:packaging:win   # bộ cài Windows + 30 kiểm tra tĩnh (cần 7z, pefile)
# Lớp học trên máy này (không cần server/PostgreSQL):
TEST_DB_DRIVER=pglite pnpm vitest run apps/server   # 56 test máy chủ trên PostgreSQL nhúng
pnpm test:e2e:local                              # 10 bước: kích hoạt ngoại tuyến + 3 điện thoại qua IP mạng
pnpm test:e2e:classpoint                         # 20 bước: nhập PDF → hoạt động → AI (giả lập, tự chạy) → 3 điện thoại theo slide → xuất PPTX → AI soạn bài trình chiếu → trình soạn kiểu PowerPoint → Trang chủ Mở lớp – QR → Add-in mã ghép nối → nhập .pptx
# Bản đóng gói / từ mã nguồn: EDU_SELF_TEST_OUT=kq.json <ứng dụng> --self-test-addin   (bước reg.exe chỉ đạt trên Windows)
pnpm test:load:local -- --students 60 --questions 8
# Bản đóng gói: EDU_SELF_TEST_OUT=kq.json apps/desktop/release/linux-unpacked/edu-interactive --self-test-local-server
# Bản đóng gói: pnpm --filter @edu/desktop dist:linux-dir rồi EDU_E2E_PACKAGED=$PWD/apps/desktop/release/linux-unpacked/edu-interactive pnpm test:e2e:phase6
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
- Giai đoạn 6: `packages/scorm/{src/{schema,manifest,build,node}.ts,assets/player.{js,css},schemas/*}`, `apps/desktop/src/pages/ScormPage.tsx`, `apps/desktop/src/components/BankBrowser.tsx`, `apps/powerpoint-addin/*`, `apps/server/src/routes/addin.ts`, `tests/e2e/{phase6-scorm,scorm-moodle,addin}.e2e.cjs`, `tests/e2e/moodle/*.php`
- Giai đoạn 7: `apps/desktop/build-resources/icon.{ico,png}`, `apps/desktop/scripts/dist-win-linux.cjs`, `tests/packaging/{verify-win-installer.py,windows-install-smoke.ps1}`, `tests/load/live-load.mjs`, `apps/server/test/ratelimit.test.ts`, `docs/{SECURITY,LOAD_TEST}.md`, `CHANGELOG.md`
- Giai đoạn 2: `packages/ai-engine/src/*`, `packages/database/migrations/002_ai.sql`, `apps/server/src/{services/ai-service,routes/ai,lib/secret-box,middleware/license}.ts`, `apps/desktop/electron/{doc-extract,content-store}.ts`, `apps/desktop/src/pages/{AiSettingsPage,LessonAiPage,QuestionBankPage}.tsx`, `apps/desktop/src/components/{MathText,LessonPlanView,QuestionView,QuestionEditor,SourceDocPicker}.tsx`, `tests/e2e/{ai.e2e.cjs,mock-ai-server.mjs}` (mock CHỈ dùng kiểm thử)

- Bài giảng tương tác: `packages/ai-engine/src/activities.ts`, `packages/database/migrations/004_presentation.sql`, `packages/document-export/src/slides.ts` (slide hoạt động, ảnh toàn trang, lọc slide cho học sinh), `apps/server/src/routes/live.ts`, `apps/desktop/src/components/{ClassPresenter,ActivityEditor,ActivityResults,AiSlideQuestions}.tsx`, `apps/desktop/src/lib/pdf-import.ts`, `apps/desktop/electron/pptx-import.ts`, `tests/fixtures/make-lesson-pptx.cjs`, `apps/student-web/src/{App,SlideView}.tsx`, `tests/e2e/classpoint.e2e.cjs`, `tests/fixtures/make-lesson-pdf.cjs`
- Lớp học trên máy này: `packages/database/src/pglite.ts`, `apps/server/src/local/{local-server,lan}.ts`, `packages/license/src/offline.ts`, `apps/desktop/electron/{local-mode,owner-tools,firewall,self-test}.ts`, `apps/desktop/scripts/prepare-local.mjs`, `apps/desktop/src/pages/{ModePage,LocalActivationPage,OwnerToolsPage}.tsx`, `apps/desktop/src/components/LocalClassPanel.tsx`, `tests/e2e/local-classroom.e2e.cjs`, `tests/load/local-load.ts`, `docs/GIAO_VIEN_LOP_HOC.md`

## Lỗi/hạn chế còn tồn tại
1. Bộ cài NSIS/Portable đã cài/gỡ tự động trên Windows Server 2025 (CI) nhưng **chưa thử tay trên Windows 10/11** và **chưa ký số** (SmartScreen sẽ cảnh báo).
2. Biểu tượng hiện tại do nhóm phát triển tự vẽ; thay bằng biểu tượng chính thức bằng cách ghi đè `build-resources/icon.{ico,png}`.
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

13. PowerPoint Add-in chưa thử trong PowerPoint thật; manifest chưa qua công cụ kiểm tra chính thức của Microsoft (xem Giai đoạn 6). Cài một chạm ở chế độ máy này (registry WEF\Developer + chứng chỉ localhost) chưa thử tay với PowerPoint trên Windows 10/11; hộp thoại tin cậy chứng chỉ của Windows chưa thử tay.
16. AI soạn bài trình chiếu và tự chọn mô hình chỉ thử với máy chủ AI giả lập; danh sách/tên mô hình thật của Google/OpenAI có thể khác — nếu vẫn lỗi cần nội dung lỗi chính xác hiện trong ứng dụng.

15. Bài giảng tương tác: nhập .pptx bằng Microsoft PowerPoint chưa thử trên máy có PowerPoint (sẽ tự chuyển sang LibreOffice/tự đọc tệp nếu PowerPoint lỗi); chưa thử điện thoại thật; AI tạo câu hỏi từ slide chỉ thử với máy chủ AI giả lập.

14. Lớp học trên máy này: chưa thử điện thoại thật qua Wi-Fi/điểm phát thật; hộp thoại UAC khi mở tường lửa chưa thử tay trên Windows 10/11 (CI chạy với quyền quản trị, không có hộp thoại). Máy chủ nhúng dùng khoảng 0,5 GB RAM khi mở lớp.

## Việc cần làm trên môi trường thật (không làm được trong môi trường phát triển)
1. Đẩy repo lên GitHub, chạy job CI `windows-installer` (build gốc trên Windows + cài/gỡ thật) hoặc làm theo checklist thủ công trong `docs/WINDOWS_BUILD.md`.
2. Mua/cấp chứng chỉ ký mã Authenticode, đặt `CSC_LINK`/`CSC_KEY_PASSWORD`.
3. Nhập API key OpenAI/Gemini thật, chạy thử soạn giáo án/câu hỏi/ảnh → bài toán; cập nhật đơn giá token.
4. Mở tệp Word/PowerPoint xuất ra trong Microsoft Office thật; bấm "Cài vào PowerPoint" trên Windows có PowerPoint, mở lại PowerPoint, nhập mã ghép nối.
5. Thử lớp học với điện thoại học sinh thật qua Wi-Fi trường; đo lại tải trên máy chủ sản xuất (`pnpm test:load -- --server https://…`).
6. Sinh khóa bản quyền sản xuất, triển khai máy chủ HTTPS theo `docs/DEPLOYMENT.md` §13.
