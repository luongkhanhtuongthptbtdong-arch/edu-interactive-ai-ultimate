# Triển khai máy chủ

> **Cách nhanh nhất:** chạy `deploy/install-ubuntu.sh` trên VPS Ubuntu, xem [VPS_SETUP.md](VPS_SETUP.md). Script tự làm các bước 1–6 dưới đây. Tài liệu này mô tả chi tiết từng bước để tự cài hoặc tùy biến.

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
6. Giới hạn tốc độ (cả trường thường chung **một IP NAT**):
   - `RATE_LIMIT_PER_MIN` (mặc định 300): giới hạn chung cho `/api`, tính theo từng tài khoản khi đã đăng nhập, theo IP khi chưa.
   - `LIVE_JOIN_LIMIT_PER_IP` (mặc định 400): số lượt vào lớp mỗi phút từ một IP.

   Trường lớn có nhiều lớp vào cùng lúc thì tăng `LIVE_JOIN_LIMIT_PER_IP`. Đo khả năng chịu tải bằng `pnpm test:load -- --students 60 --server https://…`; kết quả tham khảo ở [LOAD_TEST.md](LOAD_TEST.md).

## 11. PowerPoint Add-in (Office.js)
1. Build task pane: `pnpm --filter @edu/powerpoint-addin build` (tạo `apps/powerpoint-addin/dist`). Máy chủ phục vụ tại `/addin/` (hoặc đặt `ADDIN_WEB_DIR`). Thiếu bản build ⇒ `/addin/` trả 503 kèm hướng dẫn.
2. **Bắt buộc HTTPS** với chứng chỉ hợp lệ (PowerPoint từ chối add-in qua http): đặt `PUBLIC_BASE_URL=https://edu.truong.vn`. Manifest được sinh tại `https://edu.truong.vn/addin/manifest.xml`; nếu `PUBLIC_BASE_URL` trống hoặc là http, đường dẫn này trả 409 kèm lý do.
3. Máy giáo viên cần mạng tới `appsforoffice.microsoft.com` (Office.js do Microsoft phục vụ, không được tự đóng gói).
4. `ADDIN_ID` (GUID) giữ cố định giữa các lần cập nhật; đổi GUID ⇒ PowerPoint coi là add-in khác.
5. Cài cho giáo viên: PowerPoint trên web — *Home → Add-ins → More Add-ins → My Add-ins → Upload My Add-in*; Windows — thư mục chia sẻ + *Trust Center → Trusted Add-in Catalogs*; cả trường — quản trị Microsoft 365 *Integrated Apps* (Centralized Deployment). Trang hướng dẫn: `/addin/help.html`.
6. CSP của `/addin/` cho phép script từ `appsforoffice.microsoft.com` và cho nhúng (`frame-ancestors`) trong Office trên web (`*.officeapps.live.com`, `*.office.com`, `*.sharepoint.com`, …); các đường dẫn khác vẫn chặn nhúng.
7. **Trạng thái kiểm thử**: task pane chỉ mới kiểm thử với Office.js giả lập; trước khi dùng rộng rãi hãy thử trên PowerPoint thật của trường. Nên kiểm tra manifest bằng `npx office-addin-manifest validate manifest.xml` (công cụ của Microsoft, cần Internet).

## 12. Kiểm thử gói SCORM trên Moodle (tùy chọn, dành cho nhà phát triển)
Gói SCORM do ứng dụng Desktop tạo ra đã được kiểm thử trên Moodle 4.5. Để tái hiện trên máy Linux có PHP 8.1+ (pgsql, intl, zip, gd, sodium) và PostgreSQL:
```bash
git clone --depth 1 --branch MOODLE_405_STABLE https://github.com/moodle/moodle /opt/lms/moodle
mkdir -p /opt/lms/moodledata && chmod 777 /opt/lms/moodledata
sudo -u postgres psql -c "CREATE DATABASE moodle OWNER edu ENCODING 'UTF8' TEMPLATE template0;"
cd /opt/lms/moodle && php admin/cli/install.php --non-interactive --agree-license --lang=en \
  --wwwroot=http://127.0.0.1:8090 --dataroot=/opt/lms/moodledata --dbtype=pgsql --dbhost=127.0.0.1 \
  --dbname=moodle --dbuser=edu --dbpass=... --fullname="EDU SCORM Test" --shortname=edutest \
  --adminuser=admin --adminpass='...' --adminemail=admin@example.invalid
PHP_CLI_SERVER_WORKERS=6 php -S 127.0.0.1:8090 &      # chỉ để kiểm thử, không dùng cho sản xuất
cd /path/to/edu-interactive
MOODLE_URL=http://127.0.0.1:8090 MOODLE_DIR=/opt/lms/moodle pnpm test:e2e:phase6
```
Kịch bản dùng API PHP của Moodle (`tests/e2e/moodle/setup-scorm-course.php`) để tạo khóa học, học sinh và hoạt động SCORM từ tệp .zip, rồi Playwright đăng nhập như học sinh, làm bài và đọc dữ liệu Moodle lưu (`read-tracks.php`) + điểm sổ điểm.


## 13. Danh sách kiểm tra trước khi phát hành
1. Sinh cặp khóa bản quyền sản xuất (`pnpm keys:generate`). Đặt khóa riêng trên máy chủ, chép khóa công khai vào `apps/desktop/resources/license-public-keys.pem` (hoặc secret CI `LICENSE_PUBLIC_KEYS_PEM`) rồi build lại Desktop.
2. `.env` sản xuất: `NODE_ENV=production`, `JWT_SECRET` ≥ 32 ký tự ngẫu nhiên, `AI_KEYS_ENCRYPTION_KEY`, `PUBLIC_BASE_URL=https://…`, `ALLOW_SELF_REGISTRATION` theo chính sách.
3. HTTPS hợp lệ (mục 5); `TRUST_PROXY` đúng với reverse proxy.
4. Tạo Super Admin bằng CLI (mục 8); sao lưu CSDL **và** `AI_KEYS_ENCRYPTION_KEY`.
5. Build bộ cài và kiểm tra: `pnpm --filter @edu/desktop dist:win`, `pnpm test:packaging:win`; nên ký số (xem [WINDOWS_BUILD.md](WINDOWS_BUILD.md)).
6. Công bố phiên bản trong trang Quản trị → Phiên bản, để ứng dụng báo cập nhật.
7. Đọc [SECURITY.md](SECURITY.md) mục "Chưa kiểm chứng / rủi ro còn lại".
