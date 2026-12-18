// Chế độ lớp học trên máy này: chép các thứ máy chủ nhúng cần vào local-dist/ (đóng gói thành resources/):
//   pglite/       lõi PostgreSQL WebAssembly + tiện ích pgcrypto
//   migrations/   lược đồ CSDL (dùng chung với máy chủ trường)
//   student-web/  trang web học sinh mở trên điện thoại (/join) — phải build @edu/student-web trước.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const out = join(here, '..', 'local-dist');
const require = createRequire(join(root, 'packages', 'database', 'package.json'));
const pglite = dirname(require.resolve('@electric-sql/pglite'));
const studentWeb = join(root, 'apps', 'student-web', 'dist');
if (!existsSync(join(studentWeb, 'index.html'))) throw new Error('Chưa build trang học sinh: chạy "pnpm --filter @edu/student-web build" trước.');

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'pglite'), { recursive: true });
for (const f of ['pglite.wasm', 'initdb.wasm', 'pglite.data', 'pgcrypto.tar.gz']) cpSync(join(pglite, f), join(out, 'pglite', f));
cpSync(join(dirname(pglite), 'LICENSE'), join(out, 'pglite', 'LICENSE.txt'));
cpSync(join(root, 'packages', 'database', 'migrations'), join(out, 'migrations'), { recursive: true });
cpSync(studentWeb, join(out, 'student-web'), { recursive: true });
console.log('Local classroom resources ->', out);
