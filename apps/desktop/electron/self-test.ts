import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { join } from 'node:path';
import { startLocalServer, LOCAL_TEACHER_EMAIL, type LocalServer } from '@edu/server/local';
import { allowFirewall, firewallStatus } from './firewall.js';

interface Step { name: string; ok: boolean; detail?: string }

/**
 * Tự kiểm tra lớp học trên máy này với ĐÚNG các tệp của bản cài đặt (chạy: ứng dụng --self-test-local-server).
 * Dùng trong CI Windows: lõi PostgreSQL WASM nạp từ resources, migrations, trang học sinh /join, luồng giáo viên tạo
 * phiên -> "điện thoại" vào lớp qua địa chỉ mạng -> nộp bài, API giáo viên bị chặn từ mạng, dữ liệu còn sau khi mở lại.
 */
export async function selfTestLocalServer(resourcesDir: string): Promise<{ ok: boolean; steps: Step[] }> {
  const steps: Step[] = [];
  const check = (name: string, ok: boolean, detail?: string) => {
    steps.push({ name, ok, detail });
    if (!ok) throw new Error(`${name}: ${detail ?? 'thất bại'}`);
  };
  const dataDir = await mkdtemp(join(os.tmpdir(), 'edu-selftest-'));
  const nonLoopback = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
  const opts = {
    dataDir,
    pgliteAssetsDir: join(resourcesDir, 'pglite'),
    migrationsDir: join(resourcesDir, 'migrations'),
    studentWebDir: join(resourcesDir, 'student-web'),
    port: Number(process.env.EDU_LOCAL_PORT) || 0,
    jwtSecret: randomBytes(48).toString('base64url'),
    aiKeysEncryptionKey: randomBytes(32).toString('base64'),
    preferredAddress: () => nonLoopback,
  };
  const password = randomBytes(24).toString('base64url');
  const call = async (url: string, init: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
    const res = await fetch(url, {
      method: init.method ?? 'GET',
      headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}), ...(init.headers ?? {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const text = await res.text();
    let body: Record<string, unknown>;
    try {
      body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      body = { text };
    }
    return { status: res.status, body };
  };
  let s: LocalServer | null = null;
  try {
    const t0 = Date.now();
    s = await startLocalServer(opts);
    check('khởi động máy chủ nhúng + CSDL WASM + migrations', true, `cổng ${s.port}, ${Date.now() - t0} ms`);
    await s.ensureTeacher('Giáo viên kiểm thử', password);
    const login = await call(`${s.localUrl}/api/auth/login`, { method: 'POST', body: { email: LOCAL_TEACHER_EMAIL, password } });
    check('đăng nhập tài khoản giáo viên của máy', login.status === 200, `HTTP ${login.status}`);
    const token = login.body.accessToken as string;
    const created = await call(`${s.localUrl}/api/live/sessions`, {
      method: 'POST',
      token,
      body: { title: 'Tự kiểm tra', mode: 'open', questions: [{ question: { type: 'mcq', level: 'nhan_biet', stem: '1 + 1 = ?', explanation: '', options: ['1', '2', '3', '4'], answerIndex: 1 }, points: 1 }] },
    });
    check('tạo phiên lớp học', created.status === 201, `HTTP ${created.status}`);
    const joinUrl = created.body.joinUrl as string;
    const base = nonLoopback ? `http://${nonLoopback}:${s.port}` : s.localUrl;
    check('link QR dùng địa chỉ mạng của máy', !nonLoopback || joinUrl.startsWith(`${base}/join/`), joinUrl);
    const page = await fetch(`${base}/join/`);
    const html = await page.text();
    check('trang học sinh /join', page.status === 200 && /<div id="root">/.test(html), `HTTP ${page.status}`);
    const asset = html.match(/src="(\/join\/assets\/[^"]+\.js)"/)?.[1];
    check('tệp JS của trang học sinh', !!asset && (await fetch(`${base}${asset}`)).status === 200, asset ?? 'không thấy');
    const join = await call(`${base}/api/play/join`, { method: 'POST', body: { code: created.body.joinCode, name: 'Học sinh A' } });
    check('học sinh vào lớp qua địa chỉ mạng', join.status === 201, `HTTP ${join.status}`);
    const qid = (created.body.questions as { id: string }[])[0]!.id;
    await call(`${s.localUrl}/api/live/sessions/${created.body.id as string}/questions/${qid}/open`, { method: 'POST', token });
    const ans = await call(`${base}/api/play/answer`, { method: 'POST', headers: { 'X-Participant-Token': join.body.token as string }, body: { questionId: qid, answer: { type: 'mcq', choice: 1 } } });
    check('học sinh nộp bài', ans.status === 200, `HTTP ${ans.status}`);
    if (nonLoopback) {
      const remote = await call(`${base}/api/auth/login`, { method: 'POST', body: { email: LOCAL_TEACHER_EMAIL, password } });
      check('API giáo viên bị chặn từ mạng', remote.status === 403, `HTTP ${remote.status}`);
    }
    await s.close();
    s = await startLocalServer(opts);
    await s.ensureTeacher('Giáo viên kiểm thử', password);
    const relog = await call(`${s.localUrl}/api/auth/login`, { method: 'POST', body: { email: LOCAL_TEACHER_EMAIL, password } });
    const list = await call(`${s.localUrl}/api/live/sessions`, { token: relog.body.accessToken as string });
    check('dữ liệu còn sau khi mở lại', JSON.stringify(list.body).includes('Tự kiểm tra'), `HTTP ${list.status}`);
  } catch (err) {
    if (!steps.some((x) => !x.ok)) steps.push({ name: 'lỗi', ok: false, detail: (err as Error).message });
  } finally {
    await s?.close().catch(() => undefined);
    await rm(dataDir, { recursive: true, force: true }).catch(() => undefined);
  }
  return { ok: steps.length > 0 && steps.every((x) => x.ok), steps };
}

/** Tự kiểm tra nút "Cho phép học sinh kết nối" (CI Windows, tài khoản quản trị không có hộp thoại UAC). */
export async function selfTestFirewall(exePath: string): Promise<{ ok: boolean; steps: Step[] }> {
  const steps: Step[] = [];
  try {
    const before = await firewallStatus();
    steps.push({ name: 'đọc trạng thái tường lửa', ok: before.applicable, detail: JSON.stringify(before) });
    const after = await allowFirewall(exePath, 8787);
    steps.push({ name: 'thêm quy tắc cho phép', ok: after.allowed, detail: JSON.stringify(after) });
  } catch (err) {
    steps.push({ name: 'lỗi', ok: false, detail: (err as Error).message });
  }
  return { ok: steps.every((x) => x.ok), steps };
}

export async function writeResult(file: string | undefined, result: unknown) {
  const text = JSON.stringify(result, null, 2);
  console.log(text);
  if (file) await writeFile(file, text, 'utf8');
}
