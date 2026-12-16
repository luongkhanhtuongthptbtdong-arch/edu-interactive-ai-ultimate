# Mô hình bản quyền và bảo mật

## Thành phần
- **Mã bản quyền** `EDU-XXXXX-XXXXX-XXXXX-XXXXX` (Crockford Base32, 100 bit ngẫu nhiên). Máy chủ chỉ lưu **SHA-256** của mã + 5 ký tự cuối để hiển thị. Mã đầy đủ chỉ hiện **một lần** lúc tạo.
- **Gói**: `trial` (luôn 7 ngày, 1 thiết bị — máy chủ ép buộc), `standard`, `pro` (thời hạn và số thiết bị tùy chọn).
- **Thời hạn bắt đầu từ lần kích hoạt hợp lệ đầu tiên** (`activated_at`, `expires_at = activated_at + duration_days`), tính bằng đồng hồ máy chủ.
- **Gắn tài khoản**: lần kích hoạt đầu gắn mã với tài khoản giáo viên; tài khoản khác không dùng được mã đó.
- **Thiết bị**: fingerprint = SHA-256(`MachineGuid` của Windows). Mỗi mã có `max_devices`. Kích hoạt lại cùng máy không tốn chỗ.
- **Chống lạm dụng dùng thử**: bảng `trial_devices` — mỗi máy chỉ dùng thử một lần, kể cả với tài khoản khác.

## License lease (dùng offline có giới hạn)
Mỗi lần kích hoạt/check-in thành công, máy chủ ký một **lease** Ed25519:

```json
{ "v":1, "leaseId", "licenseId", "userId", "plan", "deviceFingerprint", "maxDevices",
  "licenseExpiresAt", "leaseExpiresAt", "issuedAt" }
```

- `leaseExpiresAt = min(now + LICENSE_OFFLINE_GRACE_DAYS (mặc định 7), licenseExpiresAt)`.
- Desktop kiểm tra **cục bộ**: chữ ký (khóa công khai nhúng sẵn, hỗ trợ nhiều khóa để xoay vòng), đúng thiết bị, chưa hết hạn bản quyền, chưa hết hạn lease, và **phát hiện quay ngược đồng hồ** (so với `issuedAt` và mốc lớn nhất từng thấy, dung sai 10 phút).
- Khi online, desktop check-in mỗi 6 giờ và khi khởi động. Máy chủ từ chối (thu hồi/tạm khóa/hết hạn/thiết bị bị gỡ/chặn) ⇒ desktop **xóa lease ngay**.
- Hệ quả có chủ đích: một máy **ngoại tuyến** chỉ bị khóa chậm nhất khi lease hết hạn (≤ 7 ngày).

## Quyền của chủ sở hữu (Super Admin)
- Chỉ **một** Super Admin: ràng buộc ở CSDL (`users_single_super_admin_uq`). Không API nào tạo/nâng quyền Super Admin; chỉ tạo bằng CLI trên máy chủ (`pnpm db:seed`). Trường `role` gửi lên khi đăng ký bị bỏ qua.
- Tạo mã (hàng loạt tới 200), dùng thử 7 ngày, gia hạn, tạm khóa/mở khóa, thu hồi (vĩnh viễn), đổi số thiết bị, gỡ thiết bị (chuyển máy), chặn/bỏ chặn thiết bị, khóa tài khoản (thu hồi mọi phiên ngay), xem lịch sử đăng nhập/sử dụng, công bố phiên bản, xem trạng thái máy chủ.
- **Mọi thao tác quản trị ghi `audit_logs`** (người làm, hành động, đối tượng, chi tiết, IP).

## Biện pháp bảo mật khác
| Mối đe dọa | Biện pháp |
|---|---|
| Đoán mật khẩu | Argon2id (19 MiB, t=2), khóa 15 phút sau 5 lần sai/email (20 lần/IP), rate limit, so sánh hash giả khi email không tồn tại |
| Đánh cắp refresh token | Lưu dạng hash; xoay vòng; phát hiện tái sử dụng thu hồi cả họ token; lưu cục bộ bằng DPAPI |
| Token giả | JWT HS256 kiểm tra issuer/audience/alg; kiểm tra trạng thái tài khoản ở mỗi request |
| SQL injection | Chỉ dùng truy vấn tham số hóa; đầu vào kiểm tra bằng zod |
| XSS trong desktop | React escape mặc định, CSP, renderer sandbox, không Node |
| Lộ bí mật trong log | Logger tự che các khóa `password/token/secret/apiKey/authorization/...` |
| Sửa lease / sửa đồng hồ | Chữ ký Ed25519; phát hiện quay ngược đồng hồ |
| Khóa riêng lọt vào bộ cài | Khóa riêng chỉ ở `secrets/` (gitignore) trên máy chủ; gói desktop đã được kiểm tra chỉ chứa khóa công khai |

## Giới hạn (nói rõ)
- **Không có cơ chế chống sao chép tuyệt đối.** Người có quyền quản trị máy có thể vá file thực thi để bỏ qua kiểm tra. Thiết kế hiện tại nhằm: không thể tự tạo mã/lease hợp lệ, không thể dùng quá thời hạn khi phải kết nối, và mọi hoạt động được ghi nhận.
- Nâng cấp có thể làm: ký số mã EXE (Authenticode), kiểm tra toàn vẹn asar (đã bật `asar integrity` của electron-builder), làm rối mã main process, ràng buộc phần cứng mạnh hơn (TPM).
- Trên máy không có kho khóa hệ điều hành (một số Linux), refresh token chỉ giữ trong RAM ⇒ phải đăng nhập lại mỗi lần mở; bản quyền offline vẫn dùng được theo lease.
