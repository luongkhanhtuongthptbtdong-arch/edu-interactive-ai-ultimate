import { defineConfig } from 'tsup';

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
    clean: true,
    sourcemap: false,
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
