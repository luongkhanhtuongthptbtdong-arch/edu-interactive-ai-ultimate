# Triển khai MIỄN PHÍ (0 đồng): Oracle Cloud + DuckDNS + GitHub

Đây là phương án không tốn tiền thay cho VPS và tên miền trả phí trong [VPS_SETUP.md](VPS_SETUP.md). Các bước cài và phát hành giống hệt bản trả phí.

| Thành phần | Dịch vụ miễn phí | Ghi chú |
|---|---|---|
| Máy chủ | **Oracle Cloud Always Free**: máy ảo ARM Ampere A1 | Cần **thẻ Visa/Mastercard để xác minh danh tính**; Oracle không trừ tiền nếu chỉ dùng tài nguyên Always Free |
| Tên miền + HTTPS | **DuckDNS** (`tentruong.duckdns.org`) + Let's Encrypt (Caddy tự xin chứng chỉ) | Đăng nhập DuckDNS bằng Google hoặc GitHub |
| Bộ cài Windows | **GitHub Actions + Releases** | Miễn phí với repo công khai |
| AI (tùy chọn) | **Gemini API — gói miễn phí** | Có giới hạn số lượt; xem lưu ý ở Bước 6 |

> **Rủi ro của dịch vụ miễn phí** — hãy đọc trước khi dùng:
> - Không có cam kết chất lượng dịch vụ.
> - Oracle đã từng **giảm hạn mức** Always Free (năm 2026 giảm từ 4 OCPU/24 GB xuống 2 OCPU/12 GB) và có thể **thu hồi máy** vượt hạn mức hoặc bị coi là nhàn rỗi.
> - Vì vậy **bắt buộc chép bản sao lưu ra ngoài** định kỳ (xem cuối trang). Mất máy chủ mà không có sao lưu là mất toàn bộ tài khoản và mã bản quyền.

---

## Bước 1. Tạo tài khoản Oracle Cloud (15 phút)
1. Vào https://www.oracle.com/cloud/free/ → **Start for free**.
2. Điền email, quốc gia; xác minh email; đặt mật khẩu.
3. **Home Region**: chọn **Singapore** hoặc **Japan** (gần Việt Nam). **Không đổi được về sau.**
4. Nhập thẻ để xác minh, chọn gói **Free Tier**. Tài khoản có thể mất vài phút đến vài giờ mới được kích hoạt.

## Bước 2. Tạo máy chủ miễn phí (10 phút)
1. Đăng nhập https://cloud.oracle.com → menu ☰ → **Compute → Instances → Create instance**.
2. **Name**: `edu-server`.
3. **Image and shape → Edit**:
   - **Image**: *Canonical Ubuntu* **24.04**.
   - **Shape**: chọn **Ampere** → `VM.Standard.A1.Flex`, kéo **2 OCPU** và **12 GB** RAM. Kiểm tra nhãn **"Always Free-eligible"**.
4. **Networking**: để mặc định (tạo VCN mới, subnet công khai), bật **Assign a public IPv4 address**.
5. **Add SSH keys**: chọn **Generate a key pair for me** → **Save private key**. Tệp `ssh-key-....key` được tải về thư mục Downloads; **giữ kỹ tệp này**.
6. **Boot volume**: để mặc định → **Create**.
7. Khi trạng thái chuyển sang **RUNNING**, chép **Public IP address**, ví dụ `140.238.1.2`.

Nếu gặp lỗi **"Out of capacity"**, vùng đang hết máy miễn phí. Thử lại sau vài giờ, hoặc đổi **Availability domain** khác ở bước 3.

## Bước 3. Mở cổng 80 và 443 trên Oracle (3 phút)
Trong trang máy vừa tạo: mục **Primary VNIC** → bấm tên **Subnet** → **Security Lists** → **Default Security List** → **Add Ingress Rules**:

| Source CIDR | IP Protocol | Destination Port Range |
|---|---|---|
| `0.0.0.0/0` | TCP | `80` |
| `0.0.0.0/0` | TCP | `443` |

Bấm **Add Ingress Rules**. Tường lửa thứ hai, iptables bên trong Ubuntu, sẽ được script **tự mở** ở Bước 5.

## Bước 4. Tạo tên miền miễn phí DuckDNS (3 phút)
1. Vào https://www.duckdns.org → đăng nhập bằng **Google** hoặc **GitHub**.
2. Ô **sub domain**: gõ tên, ví dụ `thptbinhdong-edu` → **add domain**.
3. Ở dòng vừa tạo, ô **current ip**: dán **Public IP** của Oracle → **update ip**.
4. Tên miền của bạn là: `thptbinhdong-edu.duckdns.org`.

Kiểm tra trong PowerShell trên Windows: `nslookup thptbinhdong-edu.duckdns.org`. Kết quả phải hiện đúng IP Oracle.

## Bước 5. Cài máy chủ (10–15 phút)
1. Mở **PowerShell** trên Windows, vào thư mục Downloads và khóa quyền tệp khóa SSH (OpenSSH bắt buộc):
   ```powershell
   cd $HOME\Downloads
   icacls .\ssh-key-*.key /inheritance:r /grant:r "$($env:USERNAME):R"
   ```
2. Đăng nhập máy chủ. Người dùng là **`ubuntu`**, không phải root:
   ```powershell
   ssh -i .\ssh-key-2026-12-18.key ubuntu@140.238.1.2
   ```
   (Sửa tên tệp khóa và IP cho đúng. Gõ `yes` nếu được hỏi.)
3. Cài máy chủ, **sửa tên miền và email**:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/luongkhanhtuongthptbtdong-arch/edu-interactive-ai-ultimate/main/deploy/install-ubuntu.sh -o install.sh
   sudo DOMAIN=thptbinhdong-edu.duckdns.org ADMIN_EMAIL=email-cua-ban@gmail.com bash install.sh
   ```
4. Khi xong, **lưu lại** mật khẩu Super Admin (chỉ hiện một lần) và khối **khóa công khai**.
5. Kiểm tra trên trình duyệt: `https://thptbinhdong-edu.duckdns.org/api/health` phải hiện `"ok":true`.

## Bước 6. Bộ cài Windows và sử dụng
Làm giống **Phần D, E, F** trong hướng dẫn chính ([VPS_SETUP.md](VPS_SETUP.md) Bước 3–4):
- Đặt secret `LICENSE_PUBLIC_KEYS_PEM` và variable `EDU_SERVER_URL = https://thptbinhdong-edu.duckdns.org`.
- Tạo Release `v0.1.0`, tải bộ cài, đăng nhập Super Admin, tạo mã cho giáo viên.

**AI miễn phí với Gemini:**
1. Vào https://aistudio.google.com/apikey → **Create API key**. Không cần bật thanh toán; key thuộc gói miễn phí.
2. Trong ứng dụng, đăng nhập Super Admin → **Cài đặt AI** → dán key vào ô **Gemini** → **Kiểm tra** → **Lưu**, rồi chọn Gemini làm nhà cung cấp chính.
3. Lưu ý:
   - Gói miễn phí **giới hạn số lượt mỗi phút/ngày**; khi hết lượt, ứng dụng báo lỗi rõ ràng và có thể thử lại sau.
   - Theo điều khoản của Google, dữ liệu gửi qua **gói miễn phí có thể được Google dùng để cải thiện sản phẩm**, kể cả người duyệt đọc. **Không đưa thông tin cá nhân học sinh** vào nội dung gửi AI.
   - OpenAI (GPT) không có gói API miễn phí: phải nạp tiền.

## Sao lưu ra ngoài máy chủ (quan trọng với máy miễn phí)
Máy chủ tự sao lưu mỗi ngày vào `/var/backups/edu-interactive`. Mỗi tuần, chép về máy Windows bằng PowerShell:
```powershell
cd $HOME\Downloads
ssh -i .\ssh-key-2026-12-18.key ubuntu@140.238.1.2 "sudo tar -czf /tmp/edu-backup.tar.gz -C /var/backups edu-interactive && sudo chown ubuntu /tmp/edu-backup.tar.gz"
scp -i .\ssh-key-2026-12-18.key ubuntu@140.238.1.2:/tmp/edu-backup.tar.gz .\edu-backup-$(Get-Date -Format yyyyMMdd).tar.gz
```
Cất tệp này ở nơi an toàn, chẳng hạn ổ cứng ngoài hoặc Google Drive cá nhân. **Tệp chứa khóa ký bản quyền: không chia sẻ cho ai.**

## Đã kiểm thử
Workflow **Deploy test** chạy script trên máy **ARM64 Ubuntu 24.04**, cùng loại CPU với máy Oracle miễn phí. Bài kiểm thử có giả lập tường lửa iptables mặc định của Oracle, và cho kết quả:
- Script tải Node.js bản ARM64 (kiểm tra SHA-256), tự mở cổng 80/443.
- Máy chủ chạy qua HTTPS.
- Lớp học 40 học sinh qua HTTPS/WebSocket: 0 lỗi.

**Chưa kiểm thử**: tạo máy trên chính Oracle Cloud và xin chứng chỉ Let's Encrypt thật cho tên miền DuckDNS. Hai việc này cần tài khoản của bạn.
