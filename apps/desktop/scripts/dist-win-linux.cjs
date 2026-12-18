/**
 * Build bộ cài Windows (NSIS + Portable) từ Linux khi KHÔNG có Wine dùng được.
 *
 * electron-builder tạo trình gỡ cài đặt (uninstaller) NSIS bằng cách chạy một bộ cài trung gian qua Wine.
 * Trên macOS Catalina+, chính electron-builder dùng cách khác: đọc thẳng trình gỡ cài đặt mà makensis đã nhúng
 * trong bộ cài trung gian (`UninstallerReader`, JS thuần, không chạy tệp .exe). Script này bật đúng nhánh đó
 * trên Linux; mọi bước còn lại (makensis, nén 7z, sửa tài nguyên EXE bằng resedit) giữ nguyên.
 *
 * Trên Windows hoặc CI windows-latest hãy dùng `pnpm dist:win` thông thường.
 *   node scripts/dist-win-linux.cjs            (chạy trong apps/desktop, sau `pnpm build`)
 */
const path = require('node:path');

const desktop = path.resolve(__dirname, '..');
const builderMain = require.resolve('electron-builder', { paths: [desktop] });
const appBuilderLib = path.dirname(require.resolve('app-builder-lib/package.json', { paths: [path.dirname(builderMain)] }));
const macosVersion = require(path.join(appBuilderLib, 'out/util/macosVersion.js'));
// Chỉ NsisTarget gọi isMacOsCatalina() (đã kiểm tra trong app-builder-lib 26.x) — không ảnh hưởng nơi khác.
macosVersion.isMacOsCatalina = () => true;

const { build, Platform, Arch } = require(builderMain);
build({
  projectDir: desktop,
  targets: Platform.WINDOWS.createTarget(['nsis', 'portable'], Arch.x64),
})
  .then((files) => {
    console.log('Đã tạo:\n' + files.map((f) => '  ' + path.relative(desktop, f)).join('\n'));
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
