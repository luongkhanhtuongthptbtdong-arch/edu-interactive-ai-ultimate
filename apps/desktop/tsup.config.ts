import { defineConfig } from 'tsup';
import { validateServerUrl } from './electron/api-client';

function defaultServerUrl(): string {
  const raw = process.env.EDU_DEFAULT_SERVER_URL?.trim();
  if (!raw) return '';
  // Báo lỗi ngay khi build nếu địa chỉ sai (vd. http:// tới máy chủ Internet) thay vì phát hành bản không kết nối được.
  return validateServerUrl(raw);
}

export default defineConfig([
  {
    entry: { main: 'electron/main.ts', preload: 'electron/preload.ts' },
    outDir: 'dist-electron',
    format: ['cjs'],
    outExtension: () => ({ js: '.cjs' }),
    platform: 'node',
    target: 'node22',
    external: ['electron'],
    // Gộp mã workspace, sql.js và tesseract.js vào bundle để bản đóng gói không phụ thuộc node_modules của monorepo.
    noExternal: [/^@edu\//, 'sql.js', 'tesseract.js', 'pptxgenjs'],
    // Mã máy chủ nhúng (ESM) dùng import.meta.url: cần shim khi gộp thành CommonJS.
    shims: true,
    clean: true,
    sourcemap: false,
    // Địa chỉ máy chủ của trường gắn vào bản build (CI: biến EDU_DEFAULT_SERVER_URL). Phải là HTTPS nếu không phải mạng nội bộ.
    env: { EDU_DEFAULT_SERVER_URL: defaultServerUrl() },
  },
  {
    // Worker OCR nằm cạnh lõi WASM (resources/ocr), ngoài asar để worker_threads nạp được.
    entry: { 'ocr-worker': 'electron/ocr-worker.ts' },
    outDir: 'ocr-dist',
    format: ['cjs'],
    outExtension: () => ({ js: '.cjs' }),
    platform: 'node',
    target: 'node22',
    noExternal: [/.*/],
    clean: false,
    sourcemap: false,
  },
]);
