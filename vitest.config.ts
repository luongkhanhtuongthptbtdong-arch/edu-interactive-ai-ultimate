import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/**/test/**/*.test.ts', 'apps/**/test/**/*.test.ts', 'tests/**/*.test.ts'],
    exclude: ['**/node_modules/**', 'tests/e2e/**'],
    // Các test server dùng chung một CSDL test nên chạy tuần tự theo file.
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
