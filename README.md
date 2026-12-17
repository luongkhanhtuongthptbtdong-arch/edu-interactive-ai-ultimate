# EDU INTERACTIVE AI ULTIMATE

Nền tảng AI tương tác dành cho giáo viên phổ thông — ứng dụng Windows 10/11 (64-bit) với hệ thống bản quyền tập trung do một chủ sở hữu duy nhất (Super Admin) quản lý.

> **Trạng thái hiện tại: Giai đoạn 1–5 đã lập trình và kiểm thử** (nền tảng & bản quyền; AI soạn giáo án/câu hỏi — mới thử với máy AI giả lập; thư viện học liệu, OCR, công cụ Toán; xuất Word/PDF/HTML5, tạo đề theo ma trận, thiết kế & trình chiếu, xuất PowerPoint; lớp học tương tác trực tiếp qua web/QR/WebSocket, quản lý lớp & học sinh, chấm tự động, thống kê). PowerPoint Add-in và SCORM **chưa được triển khai** — xem [PROJECT_STATUS.md](PROJECT_STATUS.md). Ứng dụng hiển thị trung thực trạng thái này, không có nút giả.

## Cấu trúc

```
apps/
  desktop/            Electron + React + TypeScript + Tailwind (ứng dụng giáo viên)
  server/             Node.js + Express 5 + TypeScript (API, xác thực, bản quyền, quản trị)
  student-web/        Trang web học sinh vào lớp trực tiếp (Vite + React + KaTeX, máy chủ phục vụ tại /join/)
  powerpoint-addin/   PowerPoint Add-in Office.js (task pane React, máy chủ phục vụ tại /addin/, manifest /addin/manifest.xml)
packages/
  shared/             Schema (zod), kiểu dữ liệu, danh sách phân hệ
  license/            Sinh mã, ký/kiểm tra lease Ed25519 (dùng chung server + desktop)
  database/           Migration PostgreSQL, pool, transaction
  ai-engine/          Gateway OpenAI/Gemini, schema giáo án/câu hỏi/ảnh → bài toán, kiểm tra nhất quán
  math-engine/        Phân tích biểu thức, đồ thị, giải phương trình bằng phân số chính xác
  document-export/    LaTeX → OMML, DOCX, HTML/PDF, tạo đề theo ma trận, giáo án, slide
  scorm/              Đóng gói SCORM 1.2 / 2004 3rd Edition (manifest + XSD chuẩn, trình phát SCO tự chấm)
docs/                 Tài liệu kiến trúc, triển khai, build, bản quyền, hướng dẫn sử dụng
scripts/              Sinh cặp khóa ký bản quyền
tests/e2e/            Kiểm thử E2E ứng dụng Electron thật
```

## Bắt đầu nhanh (môi trường phát triển)

Yêu cầu: Node.js ≥ 20.19 (khuyến nghị 22), pnpm 10, PostgreSQL 14+.

```bash
pnpm install
pnpm keys:generate                     # tạo secrets/license-signing-private.pem + khóa công khai cho desktop
cp apps/server/.env.example apps/server/.env   # điền DATABASE_URL, JWT_SECRET, LICENSE_SIGNING_PRIVATE_KEY_FILE
pnpm db:migrate                        # (server cũng tự migrate khi khởi động)
SUPER_ADMIN_EMAIL=you@example.com SUPER_ADMIN_PASSWORD='MatKhauManh2026' pnpm db:seed
pnpm dev:server                        # http://localhost:8787
pnpm dev:desktop                       # mở ứng dụng Electron (Vite HMR)
```

## Kiểm tra chất lượng

```bash
pnpm typecheck      # tsc cho mọi package
pnpm lint           # ESLint
pnpm build          # build server + desktop (kèm worker OCR + lõi WASM vào apps/desktop/ocr-dist, CSS KaTeX nhúng phông vào export-dist)
pnpm test           # Vitest: unit + tích hợp API trên PostgreSQL thật (CSDL test: TEST_DATABASE_URL)
pnpm test:e2e:desktop   # E2E Electron (cần server đang chạy + Super Admin; Linux dùng xvfb-run)
pnpm test:e2e:ai        # E2E AI + pnpm test:e2e:phase3 / phase4 / phase5 — server chạy với OPENAI_BASE_URL=http://127.0.0.1:8799/v1
                        #   và máy AI giả lập: node tests/e2e/mock-ai-server.mjs 8799 (CHỈ dùng kiểm thử)
# phase5 cần đã build apps/student-web (pnpm build) để máy chủ phục vụ /join/.
pnpm test:e2e:phase6    # Desktop → gói SCORM + kiểm XSD; đặt MOODLE_URL/MOODLE_DIR để thử luôn trên Moodle thật (docs/DEPLOYMENT.md mục 11)
pnpm test:e2e:addin     # Task pane PowerPoint với Office.js GIẢ LẬP (cần build apps/powerpoint-addin) — chưa phải PowerPoint thật
# Mỗi lần chạy E2E đăng nhập nhiều lần: giới hạn 50 lần xác thực/15 phút/IP — chạy liên tiếp nhiều bộ thì khởi động lại server dev giữa các bộ.
# Tuỳ chọn: cài LibreOffice (soffice) để test DOCX chạy kiểm tra mở tệp thật; poppler-utils (pdftotext/pdfinfo) cho E2E Giai đoạn 4.
```

## Tài liệu

- [Kiến trúc](docs/ARCHITECTURE.md)
- [Mô hình bản quyền & bảo mật](docs/LICENSING.md)
- [Triển khai máy chủ](docs/DEPLOYMENT.md)
- [Build Windows (NSIS + Portable)](docs/WINDOWS_BUILD.md)
- [Hướng dẫn sử dụng](docs/USER_GUIDE.md)
- [Chính sách dữ liệu học sinh](docs/DATA_POLICY.md)
- [Trạng thái dự án](PROJECT_STATUS.md)
