# Đưa EDU INTERACTIVE AI ULTIMATE vào sử dụng thật (VPS + bộ cài Windows)

Hướng dẫn này dành cho chủ sở hữu (Super Admin). Ước tính thời gian: 30–60 phút.
Sau khi làm xong, giáo viên chỉ cần tải bộ cài, cài đặt, tạo tài khoản và nhập mã bản quyền.

```
 Máy tính giáo viên (Windows)  ──HTTPS──►  VPS của bạn (Ubuntu)  ◄──HTTPS──  Điện thoại học sinh (/join)
   bộ cài gắn sẵn địa chỉ máy chủ          máy chủ + CSDL + khóa ký bản quyền
```

## Bước 1. Thuê VPS và tên miền
> Không muốn trả phí? Xem [FREE_SETUP.md](FREE_SETUP.md): máy chủ Oracle Cloud miễn phí + tên miền DuckDNS miễn phí.

- **VPS**: Ubuntu **24.04** (hoặc 22.04), tối thiểu 2 vCPU, 2 GB RAM, 20 GB SSD. Nhà cung cấp nào cũng được, trong nước hay quốc tế. Theo [kiểm thử tải](LOAD_TEST.md), cấu hình này dư cho vài lớp học trực tiếp cùng lúc.
- **Tên miền**: mua tên miền, hoặc dùng tên miền phụ của trường, ví dụ `edu.truong.vn`.
  Trong trang quản lý DNS, tạo **bản ghi A**: tên `edu`, giá trị là **địa chỉ IP của VPS**. Đợi vài phút đến vài giờ để bản ghi có hiệu lực.
- Mở cổng **80** và **443** trên tường lửa của nhà cung cấp, nếu nhà cung cấp có tường lửa riêng.

## Bước 2. Cài máy chủ bằng một lệnh
Đăng nhập VPS qua SSH. Trên Windows dùng PowerShell: `ssh root@<IP-VPS>`. Sau đó chạy:

```bash
curl -fsSL https://raw.githubusercontent.com/luongkhanhtuongthptbtdong-arch/edu-interactive-ai-ultimate/main/deploy/install-ubuntu.sh -o install.sh
sudo DOMAIN=edu.truong.vn ADMIN_EMAIL=email-cua-ban@truong.vn bash install.sh
```

Thay `edu.truong.vn` và email bằng thông tin của bạn. Script chạy khoảng 5–10 phút và tự làm các việc sau:
- Cài Node.js 22, PostgreSQL, Caddy. Caddy tự xin chứng chỉ HTTPS Let's Encrypt và tự gia hạn.
- Tải mã nguồn từ GitHub và build máy chủ, trang học sinh, PowerPoint Add-in.
- Sinh **ngay trên VPS** khóa ký bản quyền, các khóa bí mật và mật khẩu CSDL. **Khóa riêng không bao giờ rời VPS.**
- Tạo **Super Admin duy nhất**, chạy máy chủ như một dịch vụ (tự khởi động khi VPS khởi động lại), và sao lưu hằng ngày.

Khi xong, màn hình hiện:
1. **Mật khẩu Super Admin** (sinh ngẫu nhiên, **chỉ hiện một lần**): ghi lại ngay. Nếu muốn tự đặt, thêm `ADMIN_PASSWORD='MatKhauManh2026'` vào lệnh trên. Mật khẩu phải có ít nhất 10 ký tự, gồm cả chữ và số.
2. **Khóa công khai**: khối `-----BEGIN PUBLIC KEY----- … -----END PUBLIC KEY-----`. Khóa này được phép chia sẻ và sẽ dùng ở Bước 3.

Kiểm tra: mở `https://edu.truong.vn/api/health` trên trình duyệt, phải thấy `"ok":true`.

## Bước 3. Tạo bộ cài Windows dành riêng cho máy chủ của bạn
Thực hiện trên trang GitHub của repo: **Settings → Secrets and variables → Actions**.

| Loại | Tên | Giá trị |
|---|---|---|
| Tab **Secrets** → New repository secret | `LICENSE_PUBLIC_KEYS_PEM` | Toàn bộ khối khóa công khai ở Bước 2 (cả dòng BEGIN/END) |
| Tab **Variables** → New repository variable | `EDU_SERVER_URL` | `https://edu.truong.vn` |

Sau đó tạo bản phát hành: **Releases → Draft a new release → Choose a tag**, gõ `v0.1.0` → **Create new tag** → **Publish release**.
Khoảng 10 phút sau, GitHub tự build, kiểm tra và cài thử trên Windows rồi **đính kèm bộ cài vào trang Release**. Kiểm tra đó gồm cả việc xác nhận bộ cài nhúng đúng khóa và đúng địa chỉ máy chủ.
Trang Release công khai, giáo viên tải về không cần tài khoản GitHub.

> Nếu chưa đặt đủ secret và biến ở trên, GitHub **từ chối** đính kèm bộ cài vào Release. Điều này nhằm tránh phát hành nhầm bản thử nghiệm.
> Muốn có bộ cài mà không tạo Release: vào **Actions → CI → Run workflow**, rồi tải artifact `windows-installers`. Tải artifact cần đăng nhập GitHub.

## Bước 4. Bắt đầu sử dụng
1. Cài bộ cài vừa tạo trên máy của bạn. Windows sẽ cảnh báo vì bộ cài chưa ký số: chọn "More info" → "Run anyway". Ứng dụng tự kết nối tới `https://edu.truong.vn`.
2. Đăng nhập bằng **Super Admin** → **Quản lý bản quyền → Tạo mã bản quyền**. Chọn gói, số lượng, thời hạn, số thiết bị. **Sao chép mã ngay**, vì sau đó không xem lại được.
3. (Tùy chọn) **Cài đặt AI**: nhập API key trả phí của OpenAI và/hoặc Gemini (xem [DEPLOYMENT.md](DEPLOYMENT.md) §9).
4. Gửi cho giáo viên: link trang Release và mã bản quyền. Giáo viên cài ứng dụng → **Tạo tài khoản** → **Kích hoạt** bằng mã.
5. Lớp học trực tiếp: học sinh mở `https://edu.truong.vn/join` hoặc quét QR trên màn chiếu. Không cần cài gì.

## Vận hành
| Việc | Lệnh trên VPS |
|---|---|
| Cập nhật lên phiên bản mới trên GitHub | `sudo bash /opt/edu-interactive/app/deploy/install-ubuntu.sh update` |
| Xem trạng thái / nhật ký | `systemctl status edu-server` · `journalctl -u edu-server -n 100` |
| Khởi động lại | `sudo systemctl restart edu-server` |
| Sao lưu | Tự động mỗi ngày vào `/var/backups/edu-interactive`: `db-*.dump` (CSDL) và `config-*.tar.gz` (khóa + cấu hình). **Hãy chép ra ngoài VPS định kỳ**: mất VPS mà không có bản sao lưu thì mất toàn bộ tài khoản và mã bản quyền |
| Quên mật khẩu Super Admin | `cd /opt/edu-interactive/app/apps/server && sudo -u edu env SUPER_ADMIN_EMAIL=… SUPER_ADMIN_PASSWORD='…' node --env-file=/etc/edu-interactive/server.env dist/create-super-admin.js --reset-password` |

**Không chạy lại script với khóa mới.** Nếu xóa `/etc/edu-interactive`, script sẽ sinh khóa ký mới. Khi đó mọi ứng dụng đã cài sẽ không xác thực được bản quyền và phải cài bộ cài mới.
Script được thiết kế để chạy lại an toàn: nó giữ nguyên khóa và mật khẩu đã có.

## Đã kiểm thử những gì
Workflow **Deploy test** (`.github/workflows/deploy-test.yml`) chạy chính script này trên máy Ubuntu 24.04 và 22.04 sạch của GitHub, với tên miền `localhost` và chứng chỉ nội bộ của Caddy. Các bước kiểm tra:
- Cài mới; chạy lại không đổi khóa; chạy lệnh `update`.
- Dịch vụ tự khởi động; quyền tệp khóa là `640 root:edu`; sao lưu chạy được.
- HTTPS + HSTS; đăng nhập Super Admin; trang `/join/`; manifest add-in.
- Cổng 8787 chỉ nghe trên máy (không lộ ra ngoài).
- Lớp học **40 học sinh qua HTTPS/WebSocket** đi qua Caddy.

**Chưa kiểm thử**: xin chứng chỉ Let's Encrypt thật (cần tên miền thật trỏ về máy), và VPS của từng nhà cung cấp cụ thể.
