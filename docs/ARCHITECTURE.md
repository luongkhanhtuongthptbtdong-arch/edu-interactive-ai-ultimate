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
