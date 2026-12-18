import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { PGLITE_ASSET_FILES, pgliteDistDir } from '@edu/database';
import { LOCAL_TEACHER_EMAIL, lanAddresses, startLocalServer, type LocalServer } from '../src/local/local-server.js';

const JWT = 'local-secret-local-secret-local-secret-01';
const AIKEY = Buffer.alloc(32, 9).toString('base64');
const PASSWORD = 'mat-khau-ngau-nhien-cua-may-nay-0123456789';
/** Một địa chỉ IPv4 không phải loopback của máy chạy kiểm thử (giả lập điện thoại học sinh trong mạng). */
const NON_LOOPBACK = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address;

const tmpDirs: string[] = [];
const tmp = async () => {
  const d = await mkdtemp(path.join(os.tmpdir(), 'edu-local-'));
  tmpDirs.push(d);
  return d;
};
afterAll(async () => {
  for (const d of tmpDirs) await rm(d, { recursive: true, force: true });
});

async function json(url: string, init: RequestInit & { token?: string; body?: string } = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}), ...(init.headers ?? {}) },
  });
  return { status: res.status, body: (await res.json().catch(() => null)) as Record<string, unknown> & { error?: { code: string } } };
}

async function login(s: LocalServer) {
  const r = await json(`${s.localUrl}/api/auth/login`, { method: 'POST', body: JSON.stringify({ email: LOCAL_TEACHER_EMAIL, password: PASSWORD }) });
  expect(r.status).toBe(200);
  return r.body.accessToken as string;
}

describe('máy chủ lớp học nhúng (chế độ trên máy này)', () => {
  it('lanAddresses: chỉ lấy IPv4 mạng nội bộ, bỏ card ảo, ưu tiên Wi-Fi', () => {
    const v4 = (address: string, internal = false) => ({ address, family: 'IPv4' as const, internal, netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: null });
    const got = lanAddresses({
      'Loopback Pseudo-Interface 1': [v4('127.0.0.1', true)],
      'vEthernet (WSL)': [v4('172.20.16.1')],
      Ethernet: [v4('10.0.0.5')],
      'Wi-Fi': [v4('192.168.1.23'), { ...v4('fe80::1'), family: 'IPv6' as const, scopeid: 0 }],
      'Local Area Connection* 10': [v4('192.168.137.1')],
      Public: [v4('203.0.113.9')],
      Lan: [v4('169.254.10.10')],
    });
    expect(got.map((a) => [a.address, a.kind])).toEqual([
      ['192.168.1.23', 'wifi'],
      ['192.168.137.1', 'hotspot'],
      ['10.0.0.5', 'ethernet'],
    ]);
  });

  it('chạy đủ luồng: giáo viên tạo phiên, học sinh vào bằng link QR, nộp bài; dữ liệu còn sau khi mở lại', async () => {
    const dataDir = await tmp();
    // Nạp lõi WASM từ một thư mục riêng, giống bản đóng gói (resources/pglite).
    const assets = await tmp();
    for (const f of PGLITE_ASSET_FILES) await copyFile(path.join(pgliteDistDir(), f), path.join(assets, f));
    const opts = { dataDir, pgliteAssetsDir: assets, port: 0, jwtSecret: JWT, aiKeysEncryptionKey: AIKEY, preferredAddress: () => NON_LOOPBACK };
    let s = await startLocalServer(opts);
    try {
      expect(s.port).toBeGreaterThan(0);
      await s.ensureTeacher('Cô Lan', PASSWORD);
      const token = await login(s);
      const me = await json(`${s.localUrl}/api/auth/me`, { token });
      expect(me.body.user).toMatchObject({ role: 'teacher', fullName: 'Cô Lan' });

      // Không có Super Admin / cấp bản quyền qua máy chủ trong chế độ này; tự đăng ký bị tắt.
      expect((await json(`${s.localUrl}/api/licenses/mine`, { token })).status).toBe(404);
      expect((await json(`${s.localUrl}/api/admin/users`, { token })).status).toBe(404);
      expect((await json(`${s.localUrl}/api/auth/register`, { method: 'POST', body: JSON.stringify({ email: 'a@b.vn', password: 'Teacher12345', fullName: 'A' }) })).status).toBe(403);
      // Giáo viên tự cấu hình AI trên máy của mình (API key được mã hóa trong CSDL nhúng).
      const ai = await json(`${s.localUrl}/api/admin/ai/settings`, { token });
      expect(ai.status).toBe(200);
      expect(ai.body.encryptionConfigured).toBe(true);

      const created = await json(`${s.localUrl}/api/live/sessions`, {
        method: 'POST',
        token,
        body: JSON.stringify({
          title: 'Kiểm tra nhanh',
          mode: 'open',
          questions: [{ question: { type: 'mcq', level: 'nhan_biet', stem: 'Số nào là số nguyên tố?', explanation: '2 chỉ có hai ước', options: ['1', '2', '4', '9'], answerIndex: 1 }, points: 1 }],
        }),
      });
      expect(created.status).toBe(201);
      const joinUrl = created.body.joinUrl as string;
      const code = created.body.joinCode as string;
      if (NON_LOOPBACK) expect(joinUrl).toBe(`http://${NON_LOOPBACK}:${s.port}/join/?code=${code}`);
      expect(created.body.publicBaseUrlConfigured).toBe(!!NON_LOOPBACK);

      // "Điện thoại học sinh": gọi qua địa chỉ mạng (không phải 127.0.0.1).
      const studentBase = NON_LOOPBACK ? `http://${NON_LOOPBACK}:${s.port}` : s.localUrl;
      const join = await json(`${studentBase}/api/play/join`, { method: 'POST', body: JSON.stringify({ code, name: 'Minh' }) });
      expect(join.status).toBe(201);
      const sid = created.body.id as string;
      const qid = (created.body.questions as { id: string }[])[0]!.id;
      expect((await json(`${s.localUrl}/api/live/sessions/${sid}/questions/${qid}/open`, { method: 'POST', token })).status).toBe(200);
      const ans = await json(`${studentBase}/api/play/answer`, {
        method: 'POST',
        headers: { 'X-Participant-Token': join.body.token as string },
        body: JSON.stringify({ questionId: qid, answer: { type: 'mcq', choice: 1 } }),
      });
      expect(ans.status).toBe(200);

      if (NON_LOOPBACK) {
        // Từ mạng chỉ dùng được API học sinh: đăng nhập/quản lý lớp bị chặn dù biết mật khẩu hay token.
        expect((await json(`${studentBase}/api/health`)).status).toBe(200);
        const remoteLogin = await json(`${studentBase}/api/auth/login`, { method: 'POST', body: JSON.stringify({ email: LOCAL_TEACHER_EMAIL, password: PASSWORD }) });
        expect(remoteLogin.status).toBe(403);
        expect(remoteLogin.body.error?.code).toBe('teacher_only');
        expect((await json(`${studentBase}/api/live/sessions`, { token })).status).toBe(403);
        expect((await json(`${studentBase}/api/admin/ai/settings`, { token })).status).toBe(403);
      }
    } finally {
      await s.close();
    }

    // Mở lại: phiên và bài làm vẫn còn (CSDL lưu trên đĩa).
    s = await startLocalServer(opts);
    try {
      await s.ensureTeacher('Cô Lan', PASSWORD);
      const token = await login(s);
      const list = await json(`${s.localUrl}/api/live/sessions`, { token });
      const sessions = (list.body.sessions ?? list.body) as { title: string }[];
      expect(sessions.map((x) => x.title)).toContain('Kiểm tra nhanh');
    } finally {
      await s.close();
    }
  }, 120_000);

  it('cổng bận => tự dùng cổng kế tiếp', async () => {
    const blocker = net.createServer();
    await new Promise<void>((r) => blocker.listen(0, '0.0.0.0', () => r()));
    const busy = (blocker.address() as net.AddressInfo).port;
    const s = await startLocalServer({ port: busy, jwtSecret: JWT, aiKeysEncryptionKey: AIKEY });
    try {
      expect(s.port).toBeGreaterThan(busy);
      expect(s.port).toBeLessThanOrEqual(busy + 10);
      expect((await json(`${s.localUrl}/api/health`)).body.ok).toBe(true);
    } finally {
      await s.close();
      blocker.close();
    }
  }, 60_000);
});
