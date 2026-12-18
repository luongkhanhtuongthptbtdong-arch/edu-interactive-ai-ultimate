/**
 * Kiểm thử tải "lớp học trên máy này": khởi động máy chủ nhúng (PGlite, giống trong ứng dụng Desktop) rồi chạy
 * tests/load/live-load.mjs ở TIẾN TRÌNH KHÁC (để học sinh giả lập không tranh CPU của máy chủ trong cùng event loop).
 *
 *   pnpm test:load:local -- --students 45 --questions 8
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startLocalServer } from '../../apps/server/src/local/local-server.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = await mkdtemp(path.join(os.tmpdir(), 'edu-local-load-'));
const password = randomBytes(18).toString('base64url');
const s = await startLocalServer({ dataDir, port: 0, jwtSecret: randomBytes(48).toString('base64url'), aiKeysEncryptionKey: randomBytes(32).toString('base64') });
const { email } = await s.ensureTeacher('Giáo viên kiểm thử tải', password);
console.log(`Máy chủ nhúng (PGlite, dữ liệu trên đĩa ${dataDir}) tại ${s.localUrl}`);
const child = spawn(process.execPath, [path.join(here, 'live-load.mjs'), '--server', s.localUrl, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, LOAD_TEACHER_EMAIL: email, LOAD_TEACHER_PASSWORD: password, LOAD_SERVER_PID: String(process.pid) },
});
const code: number = await new Promise((r) => child.on('exit', (c) => r(c ?? 1)));
await s.close();
await rm(dataDir, { recursive: true, force: true });
process.exit(code);
