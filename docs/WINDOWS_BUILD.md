# Build ứng dụng Windows (NSIS Installer + Portable)

## Cách khuyến nghị: trên Windows 10/11 x64
```powershell
corepack enable
pnpm install
# Đảm bảo apps/desktop/resources/license-public-keys.pem là khóa công khai của máy chủ SẢN XUẤT
pnpm --filter @edu/desktop run dist:win
```
Kết quả trong `apps/desktop/release/`:
- `EDU-Interactive-AI-Ultimate-<version>-Setup-x64.exe` — bộ cài NSIS (chọn thư mục cài, tạo shortcut Desktop/Start Menu, có trình gỡ cài đặt).
- `EDU-Interactive-AI-Ultimate-<version>-portable.exe` — bản Portable, chạy không cần cài.

Dữ liệu cục bộ lưu tại `%APPDATA%\EDU INTERACTIVE AI ULTIMATE\` (gỡ cài đặt **không** xóa dữ liệu — `deleteAppDataOnUninstall: false`).

## CI (GitHub Actions)
`.github/workflows/ci.yml` có job `windows-installer` chạy trên `windows-latest`, tải lên artifact `windows-installers`. Đặt secret `LICENSE_PUBLIC_KEYS_PEM` (nội dung khóa CÔNG KHAI) để nhúng khóa sản xuất.

## Build từ Linux
- `electron-builder --win zip` chạy được không cần Wine (đã kiểm chứng: tạo gói `win-unpacked` + zip).
- NSIS/Portable cần Wine (32-bit + 64-bit) để tạo trình gỡ cài đặt. Trong môi trường phát triển hiện tại Wine bị lỗi hệ thống (`free(): invalid pointer`), nên **bộ cài NSIS chưa được build/kiểm thử** — dùng máy Windows hoặc CI.

## Ký số (khuyến nghị)
Đặt `CSC_LINK` (file .pfx) và `CSC_KEY_PASSWORD` khi build để ký Authenticode — giảm cảnh báo SmartScreen và giúp phát hiện EXE bị sửa.

## Biểu tượng
Đặt `apps/desktop/build-resources/icon.ico` (256×256). Hiện dùng biểu tượng Electron mặc định.

## Kiểm thử cài đặt / gỡ cài đặt (checklist thủ công)
1. Chạy Setup.exe → chọn thư mục → hoàn tất → shortcut xuất hiện → app mở.
2. Đăng nhập, kích hoạt, đóng, mở lại → vẫn kích hoạt (không cần đăng nhập lại nhờ DPAPI).
3. Settings → Apps → gỡ "EDU INTERACTIVE AI ULTIMATE" → thư mục cài và shortcut bị xóa.
4. Cài lại → dữ liệu cũ (lease, cài đặt) vẫn còn trong `%APPDATA%`.
5. Bản Portable: chạy từ USB, kiểm tra như bước 2.
