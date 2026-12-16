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
│  (GĐ2) AI Gateway → OpenAI / Gemini   (GĐ5) WebSocket lớp học            │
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
Xem [LICENSING.md](LICENSING.md).

## Công nghệ đã dùng (Giai đoạn 1)

| Thành phần | Công nghệ |
|---|---|
| Desktop | Electron 45, React 19, React Router 7, Tailwind CSS 4, Vite 8, lucide-react |
| CSDL cục bộ | SQLite qua sql.js (WASM — không cần biên dịch native cho Windows) |
| Server | Node.js 22, Express 5, zod 4, jose (JWT HS256), argon2 (Argon2id), helmet, express-rate-limit, pg |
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
