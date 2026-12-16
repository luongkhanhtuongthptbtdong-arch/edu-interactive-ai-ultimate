import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { main: 'electron/main.ts', preload: 'electron/preload.ts' },
  outDir: 'dist-electron',
  format: ['cjs'],
  outExtension: () => ({ js: '.cjs' }),
  platform: 'node',
  target: 'node22',
  external: ['electron'],
  // Gộp mã workspace và sql.js vào bundle để bản đóng gói không phụ thuộc node_modules của monorepo.
  noExternal: [/^@edu\//, 'sql.js'],
  clean: true,
  sourcemap: false,
});
