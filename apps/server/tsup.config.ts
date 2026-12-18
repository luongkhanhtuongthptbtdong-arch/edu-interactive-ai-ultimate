import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { index: 'src/index.ts', 'create-super-admin': 'src/scripts/create-super-admin.ts', migrate: '../../packages/database/src/cli-migrate.ts' },
  format: ['esm'],
  platform: 'node',
  target: 'node20',
  clean: true,
  sourcemap: true,
  // Đóng gói các package nội bộ của monorepo; thư viện bên thứ ba giữ nguyên trong node_modules.
  noExternal: [/^@edu\//],
  async onSuccess() {
    const { cp } = await import('node:fs/promises');
    await cp('../../packages/database/migrations', 'dist/migrations', { recursive: true });
  },
});
