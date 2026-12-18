# Kiến trúc EDU INTERACTIVE AI ULTIMATE

## Sơ đồ tổng thể

```
┌──────────────────────── Máy giáo viên (Windows) ─────────────────────────┐
│  Electron Desktop                                                        │
│  ┌──────────────────────┐  IPC (contextBridge, API tối thiểu)  ┌───────┐ │
│  │ Renderer (React)     │ ───────────────────────────────────▶ │ Main  │ │
│  │ - không có Node.js   │ ◀─────────────────────────────────── │process│ │
│  │ - không thấy token   │                                      │       │ │
│  └──────────────────────┘                                      │ ApiClient (fetch, token)
│                                                                │ LicenseGuard (Ed25519 verify)
│                                                                │ LocalDb (SQLite/sql.js)
│                                                                │ SecureStore (DPAPI)
│                                                                └───┬───┘ │
└────────────────────────────────────────────────────────────────────┼─────┘
                                                        HTTPS (reverse proxy)
┌────────────────────────────── Máy chủ ─────────────────────────────▼─────┐
│  apps/server (Express 5)                                                 │
│   /api/auth      đăng ký, đăng nhập, refresh xoay vòng, đăng xuất, /me   │
│   /api/licenses  kích hoạt, gia hạn lease (check-in), khóa công khai     │
│   /api/admin     CHỈ super_admin: mã bản quyền, thiết bị, người dùng,    │
│                  nhật ký, phiên bản phần mềm, trạng thái máy chủ         │
│   /api/health, /api/versions/latest (công khai)                          │
│  (GĐ2) AI Gateway → OpenAI / Gemini   (GĐ5) /ws/live + /join (học sinh)  │
│                         │                                                │
│                  PostgreSQL 16 (users, refresh_tokens, licenses,         │
│                  license_devices, trial_devices, license_leases,         │
│                  login_events, login_throttle, usage_events,             │
│                  audit_logs, app_versions)                               │
└──────────────────────────────────────────────────────────────────────────┘
```

## Nguyên tắc

1. **Bí mật chỉ ở máy chủ**: khóa riêng ký bản quyền, JWT secret, (GĐ2) API key AI. Bộ cài desktop chỉ chứa khóa *công khai*.
2. **Renderer không tin cậy**: `contextIsolation`, `sandbox`, không `nodeIntegration`, CSP chặt; mọi IPC kiểm tra kiểu tham số; token không bao giờ sang renderer.
3. **Máy chủ là nguồn sự thật** cho hạn dùng; desktop chỉ dùng lease đã ký trong thời gian ân hạn offline giới hạn.
4. **Monorepo module hóa**: `packages/*` xuất mã TypeScript nguồn; server bundle bằng tsup, desktop bundle bằng Vite (renderer) + tsup (main/preload).

## Luồng chính

### Đăng nhập
`auth:login` (IPC) → main gọi `POST /api/auth/login` → nhận access token (15 phút, chỉ giữ trong RAM của main) + refresh token (30 ngày, lưu mã hóa bằng `safeStorage`/DPAPI). Refresh token xoay vòng mỗi lần dùng; dùng lại token cũ ⇒ thu hồi cả "họ" token.

### Kích hoạt & check-in bản quyền
Xem [LICENSING.md](LICENSING.md) và rà soát bảo mật tổng thể [SECURITY.md](SECURITY.md).

## Công nghệ đã dùng (Giai đoạn 1)

| Thành phần | Công nghệ |
|---|---|
| Desktop | Electron 45, React 19, React Router 7, Tailwind CSS 4, Vite 8, lucide-react |
| CSDL cục bộ | SQLite qua sql.js (WASM — không cần biên dịch native cho Windows) |
| Server | Node.js 22, Express 5, zod 4, jose (JWT HS256), hash-wasm (Argon2id, WebAssembly), helmet, express-rate-limit, pg |
| CSDL máy chủ | PostgreSQL 16, migration SQL thuần có advisory lock |
| Mật mã bản quyền | Ed25519 (node:crypto) |
| Kiểm thử | Vitest + Supertest (PostgreSQL thật), Playwright điều khiển Electron |
| Đóng gói | electron-builder (NSIS, Portable, zip) |

## Giai đoạn 3 — học liệu, OCR, công cụ Toán
- **Thư viện học liệu** (`apps/desktop/electron/library-store.ts`): tệp sao chép vào `userData/library/<uuid>.<ext>`; thông tin + nội dung chữ trong SQLite (schema v3, bảng `library_items`), chỉ mục toàn văn **FTS4** (sql.js không có FTS5) trên văn bản đã bỏ dấu (`fold()` giữ nguyên độ dài chuỗi để cắt trích đoạn từ văn bản gốc).
- **OCR ngoại tuyến** (`electron/ocr.ts`, `electron/ocr-worker.ts`): Tesseract.js 7 (lõi WASM SIMD-LSTM) chạy trong `worker_threads`. Worker được build riêng vào `ocr-dist/` cùng lõi WASM và dữ liệu `vie`/`eng` (tessdata_best_int) bởi `scripts/prepare-ocr.mjs`, đóng gói vào `resources/ocr` **ngoài asar**. Bộ điều hợp `fetch` của worker luôn ném lỗi ⇒ không bao giờ tải dữ liệu từ CDN. Worker tự giải phóng sau 2 phút rảnh. Giấy phép: Tesseract/tesseract.js và dữ liệu tessdata — Apache-2.0 (`LICENSE-tesseract-core.txt` đi kèm).
- **Ảnh → bài toán**: ảnh giữ trong tiến trình main (`nativeImage`), thu nhỏ ≤ 2048 px JPEG 85% rồi gửi `POST /api/ai/image-problem`. Máy chủ chỉ phân tích thân 12 MB **sau** khi xác thực + kiểm tra bản quyền (các đường dẫn khác giới hạn 1 MB). `packages/ai-engine/src/image-problem.ts`: schema tách `givens` (source text/figure) / `inferred` / `unreadable`; `checkImageProblem()` đối chiếu số liệu bằng mã.
- **`packages/math-engine`**: bộ phân tích cú pháp đệ quy (không `eval`) → cây biểu thức → giá trị số / LaTeX; phân tích số (lấy mẫu, cắt đoạn tại tiệm cận bằng kiểm tra trung điểm, nghiệm bằng chia đôi + golden-section cho nghiệm kép, cực trị); phân số BigInt cho lời giải chính xác (bậc hai, hệ Gauss–Jordan).
- Thời gian chờ desktop → máy chủ: 20 giây; `POST /api/ai/*` 10 phút (AI thật + thử lại + dự phòng).

## Giai đoạn 4 — xuất tài liệu, tạo đề, trình chiếu
- **`packages/document-export`** (TypeScript thuần, chạy được cả Node lẫn trình duyệt, trừ `@edu/document-export/node`):
  - `model.ts`: mô hình tài liệu chung (khối tiêu đề/đoạn/công thức/danh sách/bảng/ảnh/ngắt trang; chữ có `$...$`).
  - `omml.ts`: LaTeX → MathML (KaTeX, `output: 'mathml'`) → **OMML** bằng bộ phân tích XML tối giản (`xml.ts`). Ánh xạ mfrac/msqrt/mroot/msup/msub/munderover/mover (dấu mũ, gạch trên, ngoặc nhọn)/mtable (eqArr, m:m)/hàng có ngoặc co giãn (m:d)/toán tử lớn (m:nary, thân dừng ở dấu quan hệ). Ghép lại dấu tiếng Việt bị KaTeX phân rã trong `\text{}`.
  - `docx.ts`: ghi OOXML trực tiếp bằng JSZip (document, styles, numbering, settings có `m:mathPr`, footer có trường PAGE, core/app props, ảnh).
  - `html.ts`: HTML tự chứa (KaTeX HTML + MathML, CSP cấm script, `@page` A4 cùng lề DOCX) cho PDF và HTML5. `katex-css.ts` (chỉ Node) nhúng phông WOFF2 thành data URI; desktop sinh sẵn `export-dist/katex-inline.css` lúc build (`scripts/prepare-export.mjs`, cùng thuật toán, đã kiểm tra trùng byte) và đóng gói vào `resources/export`.
  - `exam.ts`: `planExam()` (chọn câu theo ma trận bằng RNG mulberry32 có hạt giống, báo thiếu, chạy `checkQuestions` của ai-engine, kiểm tra tổng điểm) → `buildExam()` (mỗi mã đề một RNG riêng `seed|ma|code`: trộn câu trong phần, trộn phương án trừ câu phụ thuộc vị trí, trộn cột phải câu ghép đôi) → `examDocModel()` / `answerKeyDocModel()` / `matrixBlocks()`.
  - `lesson.ts`: giáo án → tài liệu. `slides.ts`: schema bài trình chiếu, `slideHtml()` (khung 1920×1080, phần tử có `data-k`), `deckFromLesson()`, `quizSlideFromQuestion()`, `deckPrintHtml()`.
- **Desktop** (`electron/export-service.ts`, `deck-store.ts`, `slides-export.ts`):
  - **PDF**: cửa sổ Chromium ẩn trong phiên riêng `edu-print` (chặn mọi URL không phải `file:`/`data:`, từ chối mọi quyền, sandbox, không preload), nạp HTML từ tệp tạm rồi `printToPDF` (A4 hoặc 16:9; đầu/chân trang của Chromium cho "Trang N/M"). Các lệnh in chạy tuần tự.
  - **PowerPoint**: cửa sổ offscreen cùng phiên đó dựng từng slide bằng **cùng HTML với bản xem trước**, đo hộp các phần tử `data-k` → pptxgenjs đặt hộp chữ/hình gốc PowerPoint đúng vị trí (1 px = 0,5 pt). Vùng có công thức: dịch + phóng slide để vùng đó nằm ở góc khung nhìn (tối đa 2×), lấy khung hình từ sự kiện `paint` rồi cắt (cách này không phụ thuộc kích thước màn hình; `capturePage` không dùng được với offscreen). LaTeX gốc + đáp án ghi vào ghi chú slide.
  - Bài trình chiếu lưu trong SQLite (schema v4, bảng `decks`, JSON đã kiểm tra bằng `deckSchema`). Ảnh slide lấy từ thư viện, thu nhỏ ≤ 1920 px.
  - Chỉ mở/hiện trong thư mục những tệp vừa được chính ứng dụng xuất (`export:open`/`export:reveal` kiểm tra danh sách).

## Giai đoạn 5 — lớp học trực tiếp, quản lý lớp, thống kê
```
 Điện thoại học sinh ──HTTPS──▶ /join/ (apps/student-web, React+KaTeX, cùng origin)
        │  REST /api/play/*  (header X-Participant-Token)
        │  WS   /ws/live     {"type":"auth","role":"participant","token":…}
        ▼
 apps/server ── LiveBus (EventEmitter trong tiến trình) ── ws-hub.ts (WebSocketServer noServer)
        ▲  REST /api/classes, /api/live, /api/stats (JWT + bản quyền)
        │  WS /ws/live {"role":"teacher","accessToken":…,"sessionId":…}
 Electron main: LiveSocket (WebSocket của Node, token chỉ ở main) ──IPC live:event──▶ renderer
```
- **Nguyên tắc "thông báo rồi tải lại"**: WebSocket chỉ mang `{type:'event', kind, sessionId}`; dữ liệu luôn đi qua REST đã xác thực ⇒ không có đường nào gửi đáp án/bài làm ra ngoài kiểm soát quyền. Học sinh nhận `state`/`ended`/`kicked`; giáo viên nhận thêm `participants`/`responses`.
- Kết nối giáo viên tự đóng (mã 4001) khi access token hết hạn; `LiveSocket` lấy token mới (refresh) rồi kết nối lại; lùi thời gian 1→30 s khi mất mạng; renderer tự hỏi lại 5 s khi không có thời gian thực. Ping 30 s loại bỏ kết nối chết; trạng thái "đang kết nối" của học sinh lấy từ số kết nối WS.
- **Chấm điểm** (`packages/ai-engine/src/grading.ts`, thuần, có test): trắc nghiệm theo chỉ số; Đúng/Sai theo thang 2025 (1/2/3/4 ý = 10/25/50/100%); trả lời ngắn so khớp số (dấu phẩy/chấm, phân số, dung sai làm tròn) hoặc văn bản chuẩn hóa (NFC, bỏ `$`, khoảng trắng, chữ hoa); điền khuyết/ghép đôi theo tỉ lệ; tự luận `score = null` chờ giáo viên. Giáo viên ghi đè được mọi điểm. Câu ghép đôi trộn cột phải bằng `right_order` lưu trong CSDL (không bao giờ trùng thứ tự gốc).
- **Câu hỏi gửi học sinh** dựng lại bằng `toStudentQuestion()` (danh sách trường cho phép) — test khẳng định không có `answerIndex/correct/answer/explanation/rubric/pairs`.
- **CSDL** (`003_classroom.sql`): `classes`, `students` (mã duy nhất trong lớp), `live_sessions` (mã 6 số duy nhất giữa các phiên đang mở — chỉ mục riêng phần), `session_questions` (bản sao câu hỏi tại thời điểm tạo ⇒ sửa ngân hàng không ảnh hưởng điểm cũ), `participants`, `responses` (duy nhất theo câu × học sinh, nộp lại = ghi đè khi câu còn mở). Xóa dây chuyền theo chính sách dữ liệu.
- **Giới hạn tần suất**: giới hạn chung `RATE_LIMIT_PER_MIN` tính theo tài khoản khi access token hợp lệ (kiểm chữ ký trước), theo IP khi chưa đăng nhập. API học sinh `/api/play/*` không tính vào giới hạn chung mà dùng giới hạn riêng: vào lớp `LIVE_JOIN_LIMIT_PER_IP` (mặc định 400/phút/IP, vì cả trường chung NAT), làm bài 90/phút/học sinh. Desktop gộp sự kiện dồn dập thành ≤ 2 lần tải lại/giây. Kết quả đo tải: [LOAD_TEST.md](LOAD_TEST.md).
- **Thống kê**: tính trên câu đã mở; không nộp = 0; tự luận chưa chấm loại khỏi tử và mẫu (đếm riêng). Biểu đồ thanh một chuỗi (`components/BarList.tsx`) luôn kèm bảng số liệu.

## Giai đoạn 6 — SCORM và PowerPoint Add-in
```
 Desktop (main) ── buildScorm() ──▶ goi.zip ──(giáo viên tải lên)──▶ LMS (Moodle…)
   packages/scorm: imsmanifest.xml + XSD chuẩn                       │ iframe
                   index.html + assets/{content.js, player.js, …}    ▼
                                                       player.js ── window.API (1.2) / API_1484_11 (2004)

 PowerPoint (Windows/web) ── task pane (iframe/webview) ── https://<máy chủ>/addin/  (apps/powerpoint-addin)
        Office.js (CDN Microsoft)                              │ REST /api/auth, /api/live (JWT trong bộ nhớ)
                                                               │ WS /ws/live (role teacher)
                                                               ▼
                                                          apps/server (cùng origin)
```
- **SCORM**: `buildScorm(input, assets)` thuần (JSZip) — slide dựng sẵn bằng `slideHtml()` (cùng HTML với bản xem trước/PDF), câu hỏi biên dịch KaTeX lúc đóng gói ⇒ gói không cần mạng. `content.js` chứa nội dung + khóa chấm (chấm trên trình duyệt, cùng quy tắc với `grading.ts`). `player.js` (ES5, không phụ thuộc) tìm API LMS theo chuỗi `parent` (≤ 500 cấp) rồi `opener`; ghi `suspend_data` (JSON, ≤ 4096 ký tự với 1.2) để học tiếp; thoát bằng `pagehide`. Manifest 2004 dùng `completionSetByContent/objectiveSetByContent` để LMS tin trạng thái do SCO báo.
- Tài nguyên tĩnh (`assets/`, `schemas/`) được `scripts/prepare-export.mjs` chép vào `export-dist/scorm` để bản đóng gói Electron đọc từ `resources/export/scorm`.
- **Add-in**: manifest XML (TaskPaneApp + VersionOverrides 1.0, nút trên thẻ Home) sinh động từ `PUBLIC_BASE_URL`. Task pane React kiểm tra requirement set trước mỗi thao tác: ảnh PNG qua `setSelectedDataAsync(Image)` (ImageCoercion 1.1), công thức SVG (MathJax, `fontCache: 'none'` ⇒ glyph là path) qua `XmlSvg` (ImageCoercion 1.2), slide + hộp chữ qua `PowerPoint.run` (PowerPointApi 1.4). Câu hỏi đưa lên slide dựng bằng `toStudentQuestion()` ⇒ không bao giờ chứa đáp án.

