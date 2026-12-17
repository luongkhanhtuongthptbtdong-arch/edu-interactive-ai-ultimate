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
Caddy tự chuyển tiếp WebSocket (`/ws/live`). Nếu dùng nginx, phải bật nâng cấp kết nối:
```nginx
location / {
  proxy_pass http://127.0.0.1:8787;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
  proxy_read_timeout 120s;   # > chu kỳ ping 30 s của máy chủ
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

## 9. Cấu hình AI (OpenAI / Gemini)
1. Đặt `AI_KEYS_ENCRYPTION_KEY` (32 byte ngẫu nhiên) trong `.env`, khởi động lại server. **Sao lưu khóa này** cùng bản sao lưu CSDL — thiếu nó không giải mã được API key đã lưu.
2. Lấy API key **trả phí theo API** từ nhà cung cấp (OpenAI Platform: https://platform.openai.com/api-keys; Google AI Studio: https://aistudio.google.com/apikey). Gói ChatGPT Plus/Gemini Advanced **không** cung cấp API key; phần mềm không thể và không tự lấy key từ tài khoản chat.
3. Đăng nhập desktop bằng Super Admin → **Cài đặt AI** → nhập key → "Kiểm tra" (gọi API liệt kê mô hình) → "Lưu". Key được mã hóa AES-256-GCM, chỉ hiển thị 4 ký tự cuối, không ghi vào log; giáo viên/học sinh không bao giờ nhận được key.
4. Chọn nhà cung cấp chính/dự phòng, mô hình, hạn mức yêu cầu/ngày/người, ngân sách tháng (USD) và đơn giá token (để ước tính chi phí — hãy cập nhật theo bảng giá hiện hành của nhà cung cấp).
5. Theo dõi "Nhật ký sử dụng AI" (token, chi phí ước tính, lỗi) trong cùng trang.

## 10. Lớp học trực tiếp (trang web học sinh)
1. Build trang học sinh: `pnpm --filter @edu/student-web build` (tạo `apps/student-web/dist`). Máy chủ tự phục vụ thư mục này tại `/join/` (hoặc đặt `STUDENT_WEB_DIR`). Thiếu bản build ⇒ `/join/` trả 503 kèm hướng dẫn.
2. Đặt `PUBLIC_BASE_URL` = địa chỉ học sinh mở được, ví dụ `https://edu.truong.vn` hoặc trong mạng LAN `http://192.168.1.10:8787`. Đây là địa chỉ trong link/mã QR. Không đặt ⇒ dùng địa chỉ mà ứng dụng giáo viên đang kết nối (nếu là `localhost`, ứng dụng hiển thị cảnh báo vì điện thoại học sinh không mở được).
3. Học sinh kết nối WebSocket `/ws/live` cùng tên miền; nếu proxy/tường lửa chặn WebSocket, trang học sinh tự chuyển sang hỏi lại định kỳ 4 giây (vẫn dùng được, chậm hơn).
4. **Giới hạn**: sự kiện thời gian thực nằm trong bộ nhớ một tiến trình ⇒ chỉ chạy **một** tiến trình máy chủ (không cân bằng tải nhiều instance) cho đến khi bổ sung kênh dùng chung (Redis/PostgreSQL LISTEN).
5. Chính sách lưu trữ: `STUDENT_DATA_RETENTION_DAYS` (mặc định 365), `LIVE_SESSION_MAX_HOURS` (mặc định 12) — xem [DATA_POLICY.md](DATA_POLICY.md).
