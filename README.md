# EDU INTERACTIVE AI ULTIMATE

Nền tảng AI tương tác dành cho giáo viên phổ thông — ứng dụng Windows 10/11 (64-bit) với hệ thống bản quyền tập trung do một chủ sở hữu duy nhất (Super Admin) quản lý.

> **Trạng thái hiện tại: Giai đoạn 1 (Nền tảng) đã hoàn thành và kiểm thử.** Các phân hệ AI, ngân hàng câu hỏi, lớp học tương tác, Toán học, xuất tài liệu, PowerPoint Add-in, SCORM **chưa được triển khai** — xem [PROJECT_STATUS.md](PROJECT_STATUS.md). Ứng dụng hiển thị trung thực trạng thái này, không có nút giả.

## Cấu trúc

```
apps/
  desktop/            Electron + React + TypeScript + Tailwind (ứng dụng giáo viên)
  server/             Node.js + Express 5 + TypeScript (API, xác thực, bản quyền, quản trị)
  student-web/        (Giai đoạn 5) ứng dụng web học sinh
  powerpoint-addin/   (Giai đoạn 6) Office.js Add-in
packages/
  shared/             Schema (zod), kiểu dữ liệu, danh sách phân hệ
  license/            Sinh mã, ký/kiểm tra lease Ed25519 (dùng chung server + desktop)
  database/           Migration PostgreSQL, pool, transaction
  ui, math-engine, ai-engine, document-export, scorm   (các giai đoạn sau)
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
pnpm test           # Vitest: unit + tích hợp API trên PostgreSQL thật (CSDL test: TEST_DATABASE_URL)
pnpm build          # build server + desktop
pnpm test:e2e:desktop   # E2E Electron (cần server đang chạy + Super Admin; Linux dùng xvfb-run)
```

## Tài liệu

- [Kiến trúc](docs/ARCHITECTURE.md)
- [Mô hình bản quyền & bảo mật](docs/LICENSING.md)
- [Triển khai máy chủ](docs/DEPLOYMENT.md)
- [Build Windows (NSIS + Portable)](docs/WINDOWS_BUILD.md)
- [Hướng dẫn sử dụng](docs/USER_GUIDE.md)
- [Trạng thái dự án](PROJECT_STATUS.md)
