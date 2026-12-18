# Rà soát bảo mật — EDU INTERACTIVE AI ULTIMATE

Rà soát cuối ở Giai đoạn 7 (17/12/2026), tổng hợp các biện pháp đã có và bằng chứng kiểm thử.
Mỗi dòng ghi rõ kiểm chứng bằng gì. Phần **"Chưa kiểm chứng / rủi ro còn lại"** ở cuối liệt kê điều chưa làm được.
Không có tuyên bố "chống sao chép tuyệt đối": ứng dụng chạy trên máy người dùng thì về nguyên tắc luôn có thể bị can thiệp.
Bản quyền dựa vào **máy chủ** (mã, thời hạn, thiết bị) và lease có chữ ký, nên mức độ bảo vệ chỉ hợp lý, không tuyệt đối.

## 1. Danh sách kiểm tra

| Hạng mục | Biện pháp | Bằng chứng |
|---|---|---|
| Mật khẩu | Argon2id (19 MiB, t=2, p=1 — mức khuyến nghị OWASP); không bao giờ trả về/ghi log | `apps/server/src/lib/password.ts`, `auth.test.ts` |
| Phiên đăng nhập | JWT HS256 15 phút (issuer/audience/thuật toán cố định); refresh token ngẫu nhiên 256 bit, chỉ lưu SHA-256, xoay vòng, **dùng lại ⇒ thu hồi cả chuỗi** | `auth.test.ts` |
| Chống dò mật khẩu | Khóa theo email (5 lần) và theo IP (20 lần) trong 15 phút; giới hạn 50 yêu cầu xác thực/15 phút/IP | `auth.test.ts` |
| Giới hạn tốc độ chung | 300 yêu cầu/phút: **theo tài khoản** nếu access token hợp lệ (đã kiểm chữ ký), **theo IP** nếu chưa đăng nhập hoặc token giả. API học sinh có bộ giới hạn riêng: vào lớp 400/phút/IP, làm bài 90/phút/học sinh | `ratelimit.test.ts` (token giả không lách được), `tests/load/live-load.mjs` |
| Phân quyền (RBAC) | `requireAuth` kiểm tra tài khoản còn hoạt động **mỗi yêu cầu** (khóa có hiệu lực ngay). `/api/admin/*` và `/api/admin/ai/*` yêu cầu `super_admin`. Lớp học/phiên/thống kê yêu cầu bản quyền còn hiệu lực và lọc theo `teacher_id` | `auth.test.ts`, `classroom.test.ts` (giáo viên khác nhận 404) |
| Duy nhất một Super Admin | Ràng buộc CSDL (unique index một phần); chỉ tạo bằng CLI trên máy chủ; không có API nâng quyền; đăng ký luôn tạo `teacher` | `auth.test.ts` |
| Khóa ký bản quyền | Ed25519, khóa riêng chỉ ở máy chủ (biến môi trường/tệp). Desktop chỉ nhúng **khóa công khai** | `tests/packaging/verify-win-installer.py` kiểm tra trong bộ cài: PEM là khóa công khai, không có khóa riêng, `.env`, mã TS, source map |
| API key AI | Chỉ Super Admin nhập; lưu CSDL bằng AES-256-GCM (khóa `AI_KEYS_ENCRYPTION_KEY`, AAD = nhà cung cấp); API chỉ trả **gợi ý 4 ký tự cuối**; không có trong mã nguồn/EXE; học sinh không bao giờ nhận | `ai.test.ts`; trang học sinh chỉ gọi `/api/play/*` |
| Nhật ký | `redact()` che mọi trường tên chứa pass/secret/token/api key/authorization/cookie/license key/private. Rà mã: không có lệnh log nào in mật khẩu/key | `apps/server/src/lib/logger.ts`; rà nhật ký máy chủ sau toàn bộ E2E (mục 2) |
| Nhật ký kiểm toán | Mọi thao tác quản trị (mã, thiết bị, người dùng, phiên bản, API key — chỉ ghi gợi ý) | `license.test.ts`, `ai.test.ts` |
| SQL injection | 100% truy vấn tham số hóa (`$n`); chỗ ghép chuỗi chỉ chèn **placeholder** hoặc hằng (bộ lọc trang quản trị) | Rà `grep` toàn bộ `db.query` (mục 2) |
| Kiểm tra đầu vào | zod cho mọi thân/tham số; JSON ≤ 1 MB (ảnh đề ≤ 12 MB, chỉ sau xác thực); tên học sinh cấm `<>` | test từng route |
| XSS | React tự escape; ba chỗ `dangerouslySetInnerHTML` chỉ nhận HTML do KaTeX (`trust: false`) hoặc `slideHtml` (escape mọi văn bản) tạo | `document-export.test.ts` (chuỗi `<img onerror>` bị escape) |
| Header HTTP | helmet: CSP `default-src 'self'`, HSTS, `X-Content-Type-Options`, `Referrer-Policy: no-referrer`, COOP/CORP. Trang học sinh: CSP riêng, `frame-ancestors 'none'`. `/addin`: CSP riêng cho Office | `curl -I` (mục 2), `addin.test.ts` |
| HTTPS | Máy chủ hỗ trợ TLS trực tiếp hoặc sau reverse proxy; Desktop **từ chối** máy chủ Internet không dùng HTTPS | `docs/DEPLOYMENT.md` §5 |
| Electron | `contextIsolation`, `sandbox`, `nodeIntegration: false`, `webSecurity`; CSP trong `index.html`; chặn điều hướng/cửa sổ mới (chỉ mở `https://` bằng trình duyệt ngoài); token chỉ ở tiến trình main; refresh token mã hóa bằng `safeStorage` (Windows DPAPI); cửa sổ ẩn xuất PDF/slide dùng phiên riêng chặn mạng | `apps/desktop/electron/main.ts`; E2E xác nhận renderer không có Node |
| Dữ liệu học sinh | Không cần tài khoản; token phiên ngẫu nhiên (chỉ lưu hash); tự kết thúc phiên sau 12 giờ; tự xóa dữ liệu sau 365 ngày (cấu hình được); giáo viên xóa ngay được | `docs/DATA_POLICY.md`, `classroom.test.ts` |
| Gói SCORM | CSP chỉ cho tài nguyên trong gói; **đáp án nằm trong gói** (chấm ở trình duyệt) ⇒ giao diện cảnh báo không dùng cho thi cử | `scorm.test.ts` |
| Phụ thuộc | `pnpm audit --prod`: **0 lỗ hổng** (xem mục 3) | mục 3 |

## 2. Kiểm tra đã chạy ở Giai đoạn 7

```bash
pnpm audit --prod                       # No known vulnerabilities found
pnpm audit                              # 29 cảnh báo, tất cả ở công cụ build (mục 3)
grep -rn "log\.\|console\." apps/server/src | grep -i "password\|apikey\|secret\|token"   # không có lệnh in giá trị bí mật
grep -rn 'query[<(][^)]*`[^`]*\${' apps/server/src   # 5 chỗ: đều chỉ chèn placeholder $n / hằng
curl -sI https://<máy chủ>/api/health   # đủ header helmet + HSTS
python3 tests/packaging/verify-win-installer.py apps/desktop/release   # 23/23 PASS
```

Sau khi chạy toàn bộ 7 bộ E2E, đã rà nhật ký máy chủ và dump CSDL. Các E2E có đăng nhập Super Admin, nhập API key AI `sk-mock-e2e-…1234` (máy chủ AI giả lập) và kích hoạt mã bản quyền.
- **Nhật ký máy chủ**: không có mật khẩu, access token (`eyJ…`), API key (`sk-…`) hay mã bản quyền đầy đủ. Máy chủ chỉ ghi sự kiện và lỗi, không ghi từng yêu cầu.
- **`pg_dump` toàn bộ CSDL**: 0 lần xuất hiện chuỗi API key. Bảng `ai_provider_keys` chỉ có gợi ý `…1234` và bản mã hóa; `audit_logs` không chứa key hay mật khẩu.

## 3. Phụ thuộc có cảnh báo (chỉ ở thời điểm build)

| Gói | Đường dẫn | Đánh giá |
|---|---|---|
| `tar` < 8, `glob` ≤ 14.0.5, `minimatch` < 11.0.8 | `electron-builder › app-builder-lib` | Chỉ chạy trên máy build để đóng gói tệp của chính dự án; **không có trong ứng dụng** gửi tới người dùng. Bản vá cần nâng major ⇒ chờ electron-builder cập nhật |
| `semver` < 7.8.6 (ReDoS) | `electron-builder` | **Đã vá** bằng `overrides` trong `pnpm-workspace.yaml` |
| `image-size` ≤ 2.0.2 | `pptxgenjs` | pptxgenjs bản Node gọi `require('sizeof')`, không dùng `image-size`; kiểm tra `dist-electron/main.cjs` **không chứa** mã image-size ⇒ không nằm trong ứng dụng |

## 3b. Lớp học trên máy này (0.2.0)
- Máy chủ nhúng nghe trên mạng nội bộ nhưng **chỉ** phục vụ trang `/join`, `/api/play/*`, `/api/health` và WebSocket học sinh cho máy khác; mọi API giáo viên trả 403 nếu không đến từ 127.0.0.1 (test + E2E). Không có tài khoản Super Admin, tắt tự đăng ký, không mount API bản quyền/quản trị.
- Bí mật của máy chủ nhúng (khóa ký phiên, khóa mã hóa API key AI, mật khẩu tài khoản giáo viên của máy) sinh ngẫu nhiên, lưu bằng `safeStorage` (Windows DPAPI); không gửi sang giao diện. Nếu hệ điều hành không có kho mã hóa (một số Linux), lưu tệp quyền 0600.
- Mã kích hoạt ngoại tuyến: lease Ed25519 gắn Mã máy, kiểm chữ ký bằng khóa công khai nhúng; phát hiện chỉnh lùi đồng hồ. Khóa riêng của chủ sở hữu chỉ ở tệp do chủ sở hữu giữ, mã hóa scrypt (N=2^17, r=8) + AES-256-GCM; chỉ giải mã vào bộ nhớ khi nhập đúng mật khẩu. Biến `EDU_EXTRA_PUBLIC_KEYS_FILE` (thêm khóa tin cậy cho E2E) **bị bỏ qua trong bản đóng gói**.
- Rủi ro chấp nhận: mã ngoại tuyến không thu hồi được trước hạn; Mã máy dựa trên MachineGuid của Windows (cài lại Windows ⇒ cần mã mới; người có quyền quản trị có thể sửa MachineGuid để sao chép mã sang máy khác — không chống sao chép tuyệt đối); lưu lượng HTTP trong mạng nội bộ không mã hóa (mã học sinh/bài làm có thể bị nghe lén bởi máy cùng Wi-Fi).

## 4. Chưa kiểm chứng / rủi ro còn lại
1. **Chưa có kiểm thử xâm nhập (pentest) độc lập**. Rà soát này do nhóm phát triển tự làm bằng test tự động và đọc mã.
2. **Bộ cài chưa được ký số Authenticode** (không có chứng chỉ). Windows SmartScreen sẽ cảnh báo, và không phát hiện được EXE bị sửa. Đặt `CSC_LINK`/`CSC_KEY_PASSWORD` khi build.
3. **Rate limit và kênh sự kiện nằm trong bộ nhớ một tiến trình**. Chạy nhiều instance cần Redis; khởi động lại máy chủ sẽ đặt lại bộ đếm.
4. Khóa bản quyền trong repo là khóa **phát triển**. Sản xuất phải tự sinh khóa (`pnpm keys:generate`), đặt khóa riêng trên máy chủ và build lại Desktop với khóa công khai mới.
5. **Mã vào lớp 6 chữ số** có thể bị đoán nếu kẻ tấn công dùng nhiều IP. Phiên tự hết hạn và giáo viên thấy danh sách người vào, nhưng không nên dùng cho kiểm tra quan trọng mà không có mã học sinh.
6. `AI_KEYS_ENCRYPTION_KEY` và `JWT_SECRET` nằm trong biến môi trường máy chủ. Ai có quyền root trên máy chủ thì đọc được: cần bảo vệ máy chủ và bản sao lưu CSDL.
