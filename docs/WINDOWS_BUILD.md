# Build ứng dụng Windows (NSIS Installer + Portable)

## Cách khuyến nghị: trên Windows 10/11 x64
```powershell
corepack enable
pnpm install
# Đảm bảo apps/desktop/resources/license-public-keys.pem là khóa công khai của máy chủ SẢN XUẤT
pnpm --filter @edu/desktop run dist:win
```
Kết quả trong `apps/desktop/release/`:
- `EDU-Interactive-AI-Ultimate-<version>-Setup-x64.exe`: bộ cài NSIS. Cho chọn thư mục cài, tạo shortcut Desktop/Start Menu, có trình gỡ cài đặt, giao diện tiếng Việt/Anh.
- `EDU-Interactive-AI-Ultimate-<version>-portable.exe`: bản Portable, chạy không cần cài.

Dữ liệu cục bộ lưu tại `%APPDATA%\EDU INTERACTIVE AI ULTIMATE\`. Gỡ cài đặt **không** xóa dữ liệu này (`deleteAppDataOnUninstall: false`).

## Build từ Linux (đã kiểm chứng)
```bash
pnpm --filter @edu/desktop run dist:win-from-linux
python3 tests/packaging/verify-win-installer.py apps/desktop/release   # cần 7z (p7zip-full) + pip install pefile
```
electron-builder 26 sửa tài nguyên EXE (biểu tượng, thông tin phiên bản) bằng thư viện JS, không cần Wine.
Bước duy nhất cần Wine là **chạy thử trình cài đặt để trích trình gỡ cài đặt** đã dựng sẵn. Trong môi trường phát triển, Wine bị lỗi (`free(): invalid pointer`).
Vì vậy `apps/desktop/scripts/dist-win-linux.cjs` bật nhánh có sẵn của electron-builder: đọc trình gỡ cài đặt trực tiếp từ tệp bằng JS (`UninstallerReader`, vốn dùng trên macOS Catalina trở lên).
Script chỉ ảnh hưởng tới tiến trình build đó, không sửa `node_modules`.

Bộ kiểm tra tĩnh `verify-win-installer.py` (23 mục, **đạt 23/23**) gồm:
- Định dạng NSIS-3 Unicode; có trình gỡ cài đặt và trình gỡ cũng là NSIS hợp lệ; có gói ứng dụng x64 trong cả Setup và Portable.
- EXE kiến trúc x64 có ProductName/FileVersion/Copyright; biểu tượng đủ cỡ 16/32/48/256.
- Có đủ tài nguyên: `app.asar`, khóa công khai, `sql-wasm.wasm`, OCR, CSS KaTeX, trình phát SCORM, XSD.
- PEM nhúng là khóa **công khai**; không có khóa riêng, `.env`, mã TS hay source map.

Bản đóng gói (cùng mã và cách tìm tài nguyên qua `process.resourcesPath`) đã chạy E2E thật trên Linux bằng `EDU_E2E_PACKAGED=<tệp chạy> pnpm test:e2e:phase6`. Kết quả: xuất SCORM từ giao diện, đưa lên Moodle 4.5, học sinh làm bài, sổ điểm ghi nhận.

## CI (GitHub Actions)
`.github/workflows/ci.yml` có job `windows-installer` trên `windows-latest`:
1. `dist:win`, tức build gốc trên Windows.
2. `verify-win-installer.py`: kiểm tra tĩnh như trên.
3. `tests/packaging/windows-install-smoke.ps1`: **cài đặt im lặng thật** (`/S /D=…`). Kiểm tra tệp, shortcut và mục Apps & features; mở ứng dụng 15 giây (phải không crash); gỡ cài đặt im lặng rồi kiểm tra tệp và shortcut đã bị xóa; chạy bản Portable.
4. Tải lên artifact `windows-installers`.

Đặt secret `LICENSE_PUBLIC_KEYS_PEM` (nội dung khóa CÔNG KHAI) để nhúng khóa sản xuất.
> Kết quả: đạt trên CI GitHub Actions (run 50246264070, Windows Server 2025) — build gốc, 23/23 kiểm tra tĩnh, 19/19 bước cài/chạy/gỡ/Portable. Chưa thử tay trên Windows 10/11 desktop (giao diện, DPAPI, SmartScreen).

## Ký số (khuyến nghị cho phát hành)
Đặt `CSC_LINK` (tệp .pfx) và `CSC_KEY_PASSWORD` khi build để ký Authenticode. Việc ký giúp giảm cảnh báo SmartScreen và phát hiện được EXE bị sửa. Bộ cài hiện **chưa ký**.

## Biểu tượng
`apps/desktop/build-resources/icon.ico` (16–256 px) và `icon.png` (512 px): ô vuông bo góc xanh đậm, mũ tốt nghiệp vàng, chữ "EDU" trắng.
Dùng cho EXE, bộ cài, trình gỡ cài đặt và bản Linux. Thay bằng biểu tượng chính thức của đơn vị bằng cách ghi đè hai tệp này.

## Kiểm thử cài đặt / gỡ cài đặt thủ công (trên máy Windows thật)
1. Chạy Setup.exe → chọn thư mục → hoàn tất. Shortcut xuất hiện và ứng dụng mở được.
2. Đăng nhập, kích hoạt, đóng, mở lại: vẫn ở trạng thái kích hoạt, không cần đăng nhập lại nhờ DPAPI.
3. Settings → Apps → gỡ "EDU INTERACTIVE AI ULTIMATE": thư mục cài và shortcut bị xóa.
4. Cài lại: dữ liệu cũ (lease, cài đặt) vẫn còn trong `%APPDATA%`.
5. Bản Portable: chạy từ USB, kiểm tra như bước 2.
6. SmartScreen: bản chưa ký sẽ hiện "Windows protected your PC" → "More info" → "Run anyway".
