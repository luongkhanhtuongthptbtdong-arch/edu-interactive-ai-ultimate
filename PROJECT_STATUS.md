# PROJECT STATUS — EDU INTERACTIVE AI ULTIMATE

Cập nhật: 2026-12-16 · Phiên bản: 0.1.0

Chú giải: ✅ Đã kiểm thử thành công (có test tự động/E2E) · 🟢 Đã chạy thử · 🟡 Đã lập trình, chưa kiểm thử đầy đủ · ⛔ Chưa triển khai do thiếu dịch vụ/môi trường · ⬜ Chưa làm

## Tổng quan giai đoạn
| Giai đoạn | Trạng thái |
|---|---|
| 1 – Nền tảng | **Hoàn thành** (trừ bộ cài NSIS — xem dưới) |
| 2 – AI | ⬜ Chưa làm |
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

## Lệnh tái hiện kiểm thử
```bash
pnpm typecheck && pnpm lint && pnpm test        # 37 test (9 license + 10 auth + 8 license API + ...)
pnpm build
# E2E (cần server chạy ở :8787 và Super Admin owner@edu.local / OwnerPass2026 hoặc biến E2E_ADMIN_*):
pnpm test:e2e:desktop
```

## File chính đã tạo
- `packages/shared/src/{schemas,types}.ts` — schema zod, kiểu, danh sách phân hệ
- `packages/license/src/{keys,lease}.ts` — sinh mã, ký/kiểm tra lease
- `packages/database/{migrations/001_foundation.sql, src/*}` — schema & migration
- `apps/server/src/{app,config,index}.ts`, `routes/{auth,licenses,admin,public}.ts`, `services/license-service.ts`, `lib/*`, `scripts/create-super-admin.ts`
- `apps/desktop/electron/{main,preload,api-client,license-guard,local-db,secure-store,device}.ts`
- `apps/desktop/src/{App,main}.tsx`, `pages/*`, `pages/admin/*`, `components/*`
- `tests/e2e/desktop.e2e.cjs`, `.github/workflows/ci.yml`, `docs/*`

## Lỗi/hạn chế còn tồn tại
1. Bộ cài NSIS/Portable chưa được tạo (xem trên).
2. Chưa có biểu tượng ứng dụng riêng (`build-resources/icon.ico`).
3. Trên Linux không có keyring: phải đăng nhập lại mỗi lần mở app (có thông báo + nút "Đăng nhập lại"). Windows dùng DPAPI nên không bị.
4. Rate limit dùng bộ nhớ trong tiến trình — khi chạy nhiều instance server cần store dùng chung (Redis).
5. Khóa ký trong repo (`apps/desktop/resources/license-public-keys.pem`) là khóa **phát triển**; môi trường sản xuất phải tự sinh khóa và build lại desktop.
6. Chính sách lưu trữ/xóa dữ liệu học sinh: chưa áp dụng vì chưa có dữ liệu học sinh (Giai đoạn 5).

## Việc tiếp theo (Giai đoạn 2 – AI)
1. `packages/ai-engine`: provider OpenAI (Responses/Chat Completions) và Gemini (generateContent), retry có backoff, timeout, chuyển nhà cung cấp dự phòng.
2. Bảng `ai_provider_configs` (API key mã hóa AES-256-GCM bằng khóa môi trường), `ai_usage` (token, chi phí ước tính), hạn mức theo ngày/tháng/người dùng.
3. API Super Admin: cấu hình key, kiểm tra kết nối, chọn mô hình, hạn mức; API giáo viên: soạn giáo án, sinh câu hỏi (JSON có schema + bước kiểm tra nhất quán).
4. Đọc tài liệu: trích văn bản PDF/DOCX/PPTX phía máy chủ làm ngữ cảnh.
5. Desktop: trang "Cài đặt AI" (chủ sở hữu), "Soạn bài giảng AI", "Ngân hàng câu hỏi" (lưu SQLite cục bộ, dùng offline).
