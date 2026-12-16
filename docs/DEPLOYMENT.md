# Triển khai máy chủ

## 1. Chuẩn bị
- Linux (Ubuntu 22.04/24.04 khuyến nghị), Node.js 22, pnpm 10, PostgreSQL 14+.
- Tên miền và chứng chỉ TLS (Caddy tự cấp Let's Encrypt, hoặc nginx + certbot).

## 2. CSDL
```bash
sudo -u postgres psql -c "CREATE USER edu WITH PASSWORD 'MAT_KHAU_MANH';"
sudo -u postgres psql -c "CREATE DATABASE edu_interactive OWNER edu;"
```

## 3. Mã nguồn & cấu hình
```bash
git clone <repo> edu-interactive && cd edu-interactive
pnpm install --frozen-lockfile
pnpm keys:generate            # CHỈ chạy một lần cho môi trường sản xuất; sao lưu secrets/ an toàn
cp apps/server/.env.example apps/server/.env && chmod 600 apps/server/.env
# Điền: DATABASE_URL, JWT_SECRET (>=32 ký tự ngẫu nhiên), LICENSE_SIGNING_PRIVATE_KEY_FILE (đường dẫn tuyệt đối)
pnpm --filter @edu/server build
SUPER_ADMIN_EMAIL=... SUPER_ADMIN_PASSWORD=... SUPER_ADMIN_NAME="..." pnpm db:seed
```
> Sau `keys:generate`, file `apps/desktop/resources/license-public-keys.pem` chứa khóa công khai tương ứng — **phải build bộ cài desktop với file này**, nếu không desktop sẽ từ chối lease ("khóa không được tin cậy").

## 4. Chạy dịch vụ (systemd)
`/etc/systemd/system/edu-server.service`:
```ini
[Unit]
Description=EDU INTERACTIVE API
After=network.target postgresql.service

[Service]
WorkingDirectory=/opt/edu-interactive/apps/server
ExecStart=/usr/bin/node --env-file=.env dist/index.js
Restart=always
User=edu
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```
```bash
sudo systemctl enable --now edu-server
curl http://127.0.0.1:8787/api/health
```
Máy chủ tự chạy migration khi khởi động (có advisory lock, an toàn khi nhiều tiến trình).

## 5. HTTPS (bắt buộc khi ra Internet)
Caddyfile:
```
edu.example.vn {
  reverse_proxy 127.0.0.1:8787
}
```
Giữ `TRUST_PROXY=loopback` để rate limit/nhật ký lấy đúng IP người dùng. Ứng dụng desktop từ chối địa chỉ máy chủ Internet không dùng HTTPS.

## 6. Sao lưu
```bash
# Hằng ngày (cron): giữ 14 bản
pg_dump -Fc edu_interactive > /backup/edu-$(date +%F).dump && find /backup -name 'edu-*.dump' -mtime +14 -delete
```
Sao lưu riêng, an toàn thư mục `secrets/` (mất khóa riêng ⇒ phải phát hành lại bộ cài desktop với khóa mới).

## 7. Xoay vòng khóa ký bản quyền
1. `pnpm keys:generate --force` (khóa công khai mới được **nối thêm** vào `license-public-keys.pem`).
2. Phát hành bộ cài desktop mới (chứa cả khóa cũ và mới), chờ người dùng cập nhật.
3. Chuyển `LICENSE_SIGNING_PRIVATE_KEY_FILE` sang khóa mới, khởi động lại server.

## 8. Đặt lại mật khẩu Super Admin
```bash
SUPER_ADMIN_EMAIL=... SUPER_ADMIN_PASSWORD='MatKhauMoi2026' pnpm db:seed -- --reset-password
```
(Thu hồi mọi phiên đăng nhập hiện có của Super Admin và ghi nhật ký kiểm toán.)
