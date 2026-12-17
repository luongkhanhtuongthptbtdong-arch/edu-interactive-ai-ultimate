# Chính sách dữ liệu học sinh

Áp dụng cho phân hệ **Lớp học tương tác trực tiếp**, **Quản lý lớp học và học sinh**, **Thống kê** (Giai đoạn 5).
Nhà trường/giáo viên là bên quyết định mục đích xử lý dữ liệu; phần mềm cung cấp công cụ để thực hiện chính sách dưới đây.
Đơn vị triển khai cần đối chiếu với quy định hiện hành về bảo vệ dữ liệu cá nhân (Nghị định 13/2023/NĐ-CP) và quy chế của nhà trường.

## 1. Dữ liệu được lưu
| Dữ liệu | Nơi lưu | Ghi chú |
|---|---|---|
| Họ và tên học sinh, mã học sinh (do hệ thống sinh ngẫu nhiên 6 ký tự) | PostgreSQL máy chủ, bảng `students` | **Không** lưu ngày sinh, giới tính, SĐT, email, ảnh, địa chỉ |
| Tên hiển thị trong phiên, thời điểm vào/hoạt động gần nhất | `participants` | Chế độ "tự do": tên do học sinh tự nhập |
| Bài làm, điểm, ai chấm (tự động/giáo viên) | `responses` | |
| Mã phiên của học sinh (token) | `participants.token_hash` | Chỉ lưu **băm SHA-256**; token gốc nằm trong `localStorage` của trình duyệt học sinh |
| Địa chỉ IP | **Không lưu** cho học sinh | Chỉ dùng tạm trong bộ nhớ để giới hạn tần suất (chống dò mã) |

Học sinh **không cần tài khoản**, không cài đặt; trang web học sinh không dùng cookie theo dõi, không tải tài nguyên bên thứ ba (CSP `default-src 'self'`).

## 2. Ai được xem
- Chỉ **giáo viên sở hữu** lớp/phiên (kiểm tra `teacher_id` ở mọi API; người khác nhận 404).
- Super Admin **không** có giao diện xem danh sách học sinh/bài làm của giáo viên.
- Học sinh chỉ thấy câu hỏi (đã loại đáp án/lời giải), bài làm và kết quả **của chính mình**; đáp án chỉ hiện sau khi giáo viên công bố. Nhập sai mã học sinh không làm lộ danh sách lớp.

## 3. Thời hạn lưu trữ (tự động)
Máy chủ chạy tác vụ khi khởi động và mỗi 6 giờ (`apps/server/src/live/retention.ts`):
1. Phiên mở quá `LIVE_SESSION_MAX_HOURS` (mặc định **12 giờ**) ⇒ tự kết thúc.
2. Phiên đã kết thúc quá `STUDENT_DATA_RETENTION_DAYS` (mặc định **365 ngày**) ⇒ **xóa vĩnh viễn** phiên, người tham gia, bài làm. Mỗi lần xóa ghi nhật ký kiểm toán `retention.purge` (chỉ ghi số lượng, không ghi tên).

Danh sách lớp/học sinh giữ đến khi giáo viên xóa (thường cuối năm học).

## 4. Xóa theo yêu cầu
| Thao tác (ứng dụng giáo viên) | Hậu quả |
|---|---|
| Xóa học sinh khỏi lớp | Xóa họ tên, mã và **toàn bộ bài làm** của em trong mọi phiên |
| Xóa lớp | Xóa danh sách học sinh + bài làm gắn với các em; phiên vẫn còn nhưng mất liên kết lớp |
| Mời học sinh ra khỏi phiên | Xóa người tham gia và bài làm trong phiên đó; token mất hiệu lực ngay |
| Xóa phiên | Xóa phiên, người tham gia, bài làm |
| Xóa tài khoản giáo viên (Super Admin) | Xóa dây chuyền mọi lớp, học sinh, phiên của giáo viên |

Thao tác xóa lớp/học sinh/phiên được ghi nhật ký kiểm toán (không ghi bài làm).
Bản sao lưu CSDL (`pg_dump`) có thể còn chứa dữ liệu đã xóa đến khi bản sao lưu hết hạn (mặc định 14 ngày — xem DEPLOYMENT.md).

## 5. Bảo mật
- HTTPS bắt buộc khi ra Internet (WebSocket dùng `wss://` cùng tên miền). Trong mạng LAN của trường có thể dùng HTTP nội bộ — hãy cân nhắc rủi ro nghe lén trong mạng Wi-Fi dùng chung.
- Giới hạn tần suất: vào lớp 120 lần/phút/IP (cả lớp thường chung một IP); thao tác của từng học sinh 90 lần/phút/token.
- Kiểm tra dữ liệu vào bằng zod; bài làm tự luận tối đa 5.000 ký tự; câu hỏi gửi học sinh được dựng lại từ danh sách trường cho phép (`toStudentQuestion`), không bao giờ gửi đối tượng câu hỏi gốc.
- CSV xuất ra chặn chèn công thức Excel (ô bắt đầu bằng `= + - @`).
