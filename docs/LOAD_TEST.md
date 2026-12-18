# Kiểm thử tải — Lớp học tương tác trực tiếp

Công cụ: `tests/load/live-load.mjs`. Công cụ chạy trên **máy chủ thật**: Express + PostgreSQL 16 + WebSocket, cùng mã với bản sản xuất.

```bash
pnpm test:load -- --students 60 --questions 8       # mặc định 60 học sinh, 8 câu
node tests/load/live-load.mjs --students 120 --questions 6 --server https://edu.truong.vn
```

## Kịch bản (mô phỏng một tiết học)
1. Giáo viên (tài khoản mới, có bản quyền) tạo phiên 8 câu, xen kẽ trắc nghiệm và trả lời ngắn.
2. N học sinh **vào lớp cùng lúc** bằng mã 6 số, mỗi em giữ một WebSocket.
3. Giáo viên mở từng câu. Học sinh nhận thông báo qua WebSocket rồi tải đề (`/api/play/state`), "suy nghĩ" 0,3–2 giây và nộp bài. Mỗi học sinh có tỉ lệ đúng riêng, từ 40% đến 90%.
4. Giáo viên ngừng nhận bài, công bố đáp án, chuyển câu. Bảng điều khiển giáo viên tải lại theo sự kiện, gộp ≤ 2 lần/giây như ứng dụng Desktop.
5. **Đối chiếu**: số bài máy chủ ghi và số câu máy chủ chấm đúng phải **khớp tuyệt đối** với số học sinh giả lập đã nộp/trả lời đúng. Cuối giờ tất cả phải còn trực tuyến.

Tiêu chí ĐẠT: mọi học sinh vào được lớp, 0 lỗi HTTP/WebSocket, số liệu khớp, p95 nộp bài < 1 s, p95 thông báo < 1 s.

## Kết quả (17/12/2026)
Máy chạy: 4 vCPU, 16 GB RAM. Máy chủ và học sinh giả lập chạy **trên cùng một máy** (cùng IP), và máy chủ ở chế độ phát triển.

| Kịch bản | Vào lớp p95 | Thông báo WS p95 | Tải đề p95 | Nộp bài p95 / max | Lỗi | Số liệu | RSS máy chủ |
|---|---|---|---|---|---|---|---|
| 60 học sinh × 8 câu | 216 ms | 57 ms | 55 ms | 10 ms / 21 ms | 0 / 2045 yêu cầu | 480 bài, 307 đúng: khớp | 107 → 139 MB |
| 120 học sinh × 6 câu | 212 ms | 101 ms | 87 ms | 8 ms / 72 ms | 0 / 3051 yêu cầu | 720 bài, 464 đúng: khớp | 106 → 161 MB |
| 4 lớp × 45 học sinh **song song** (180 học sinh, 4 giáo viên, cùng IP) | — | 75–112 ms | — | 9–20 ms | 0 / 4702 yêu cầu | cả 4 lớp khớp | — |

Kết luận: với 40–60 học sinh/lớp (yêu cầu đề ra), máy chủ đáp ứng dư. Trên phần cứng này, ở 180 học sinh đồng thời độ trễ vẫn dưới 120 ms.

### Lớp học trên máy này (máy chủ nhúng PGlite, 18/12/2026)
`pnpm test:load:local -- --students N --questions 8`: máy chủ nhúng giống trong ứng dụng Desktop, dữ liệu ghi đĩa; học sinh giả lập ở tiến trình khác.

| Kịch bản | Vào lớp p95 | Thông báo WS p95 | Tải đề p95 | Nộp bài p95 / max | Lỗi | Số liệu | RSS |
|---|---|---|---|---|---|---|---|
| 45 học sinh × 8 câu | 165 ms | 96 ms | 82 ms | 10 ms / 17 ms | 0 / 1547 | 360 bài, 237 đúng: khớp | 509 → 554 MB |
| 60 học sinh × 8 câu | 166 ms | 124 ms | 112 ms | 8 ms / 13 ms | 0 / 2042 | 480 bài, 301 đúng: khớp | 525 → 586 MB |

PGlite chỉ có một kết nối (các truy vấn xếp hàng) nhưng vẫn dư cho một lớp. RSS gồm cả trình chạy TypeScript của phép thử. Giới hạn thực tế ở lớp học thường là bộ phát Wi-Fi (điện thoại phát Wi-Fi thường chỉ cho 10–15 máy).

## Lỗi phát hiện nhờ kiểm thử tải (đã sửa)
Lần chạy đầu với 120 học sinh: **60 học sinh bị từ chối** (HTTP 429 "Quá nhiều lượt vào lớp từ mạng này").
- Giới hạn vào lớp 120 lượt/phút/IP quá thấp, vì cả trường thường đi ra Internet qua **một IP NAT**.
- Giới hạn chung 300 yêu cầu/phút tính **theo IP** cho cả giáo viên đã đăng nhập. Bảng điều khiển mỗi giáo viên có thể tải lại tới 120 lần/phút, nên chỉ 3–4 giáo viên cùng trường mở lớp là đã chạm trần.

Cách sửa (có test `apps/server/test/ratelimit.test.ts`):
- Giới hạn chung tính **theo tài khoản** khi access token hợp lệ. Khóa giới hạn chỉ dùng tài khoản **sau khi** kiểm chữ ký JWT, nên token giả vẫn bị tính theo IP và không lách được.
- API học sinh (`/api/play/*`) dùng bộ giới hạn riêng: vào lớp `LIVE_JOIN_LIMIT_PER_IP` (mặc định 400/phút/IP); tải đề và nộp bài 90/phút/học sinh.
- Hai giới hạn cấu hình được: `RATE_LIMIT_PER_MIN` và `LIVE_JOIN_LIMIT_PER_IP`.

## Giới hạn của phép thử
- Tất cả học sinh giả lập chạy từ một máy, trên mạng nội bộ có độ trễ ≈ 0. **Chưa thử với điện thoại thật qua Wi-Fi trường.** Wi-Fi yếu sẽ làm thời gian vào lớp và nộp bài dài hơn, nhưng đó là giới hạn của mạng, không phải của máy chủ.
- Học sinh giả lập dùng REST + WebSocket giống trang web học sinh nhưng không tải giao diện HTML/JS. Tải tệp tĩnh `/join` do trình duyệt cache.
- Máy chủ là một tiến trình. Nhiều trường dùng chung một máy chủ lớn hơn mức trên cần đo lại trên máy chủ thật, xem [DEPLOYMENT.md](DEPLOYMENT.md).
