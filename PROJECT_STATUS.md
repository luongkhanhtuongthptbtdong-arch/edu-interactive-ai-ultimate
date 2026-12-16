# PROJECT STATUS — EDU INTERACTIVE AI ULTIMATE

Cập nhật: 2026-12-16 · Phiên bản: 0.1.0

Chú giải: ✅ Đã kiểm thử thành công (có test tự động/E2E) · 🟢 Đã chạy thử · 🟡 Đã lập trình, chưa kiểm thử đầy đủ · ⛔ Chưa triển khai do thiếu dịch vụ/môi trường · ⬜ Chưa làm

## Tổng quan giai đoạn
| Giai đoạn | Trạng thái |
|---|---|
| 1 – Nền tảng | **Hoàn thành** (trừ bộ cài NSIS — xem dưới) |
| 2 – AI | **Phần lõi hoàn thành** — đã kiểm thử với máy chủ AI giả lập; **chưa kiểm thử với OpenAI/Gemini thật** (không có API key). Tạo đề theo ma trận/trộn đề/chấm điểm chưa làm. |
| 3 – Học liệu | ⬜ Chưa làm |
| 4 – Tài liệu | ⬜ Chưa làm |
| 5 – Lớp học tương tác | ⬜ Chưa làm |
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

## Lệnh tái hiện kiểm thử
```bash
pnpm typecheck && pnpm lint && pnpm test        # 61 test / 8 file (cần PostgreSQL, xem README)
pnpm build
# E2E (cần server chạy ở :8787 và Super Admin owner@edu.local / OwnerPass2026 hoặc biến E2E_ADMIN_*):
pnpm test:e2e:desktop                            # Giai đoạn 1: 12 bước
# Giai đoạn 2: server phải chạy với OPENAI_BASE_URL=http://127.0.0.1:8799/v1 và mock:
node tests/e2e/mock-ai-server.mjs 8799 &
pnpm test:e2e:ai                                 # 7 bước
```

## File chính đã tạo
- `packages/shared/src/{schemas,types}.ts` — schema zod, kiểu, danh sách phân hệ
- `packages/license/src/{keys,lease}.ts` — sinh mã, ký/kiểm tra lease
- `packages/database/{migrations/001_foundation.sql, src/*}` — schema & migration
- `apps/server/src/{app,config,index}.ts`, `routes/{auth,licenses,admin,public}.ts`, `services/license-service.ts`, `lib/*`, `scripts/create-super-admin.ts`
- `apps/desktop/electron/{main,preload,api-client,license-guard,local-db,secure-store,device}.ts`
- `apps/desktop/src/{App,main}.tsx`, `pages/*`, `pages/admin/*`, `components/*`
- `tests/e2e/desktop.e2e.cjs`, `.github/workflows/ci.yml`, `docs/*`
- Giai đoạn 2: `packages/ai-engine/src/*`, `packages/database/migrations/002_ai.sql`, `apps/server/src/{services/ai-service,routes/ai,lib/secret-box,middleware/license}.ts`, `apps/desktop/electron/{doc-extract,content-store}.ts`, `apps/desktop/src/pages/{AiSettingsPage,LessonAiPage,QuestionBankPage}.tsx`, `apps/desktop/src/components/{MathText,LessonPlanView,QuestionView,QuestionEditor,SourceDocPicker}.tsx`, `tests/e2e/{ai.e2e.cjs,mock-ai-server.mjs}` (mock CHỈ dùng kiểm thử)

## Lỗi/hạn chế còn tồn tại
1. Bộ cài NSIS/Portable chưa được tạo (xem trên).
2. Chưa có biểu tượng ứng dụng riêng (`build-resources/icon.ico`).
3. Trên Linux không có keyring: phải đăng nhập lại mỗi lần mở app (có thông báo + nút "Đăng nhập lại"). Windows dùng DPAPI nên không bị.
4. Rate limit dùng bộ nhớ trong tiến trình — khi chạy nhiều instance server cần store dùng chung (Redis).
5. Khóa ký trong repo (`apps/desktop/resources/license-public-keys.pem`) là khóa **phát triển**; môi trường sản xuất phải tự sinh khóa và build lại desktop.
6. Chính sách lưu trữ/xóa dữ liệu học sinh: chưa áp dụng vì chưa có dữ liệu học sinh (Giai đoạn 5).

7. AI chưa được thử với OpenAI/Gemini thật (thiếu API key) — có thể khác biệt nhỏ về định dạng phản hồi của mô hình mới; lớp sửa JSON + schema sẽ báo lỗi rõ thay vì hiển thị sai.
8. Ngân hàng câu hỏi chưa có tạo đề theo ma trận, trộn đề, chấm điểm.

## Việc tiếp theo (Giai đoạn 3 – Học liệu)
1. Thư viện học liệu cục bộ: nhập tệp (PDF/DOCX/PPTX/ảnh/video), gắn thẻ môn/lớp/chủ đề, tìm kiếm toàn văn (FTS trong SQLite).
2. Công cụ Toán học: soạn LaTeX có xem trước KaTeX, chuyển LaTeX → MathML (MathML → OMML ở Giai đoạn 4).
3. Quét ảnh/OCR: dùng mô hình vision qua AI Gateway (cần API key) — phân biệt dữ liệu quan sát được và dữ liệu suy luận, không tự thêm số đo.
