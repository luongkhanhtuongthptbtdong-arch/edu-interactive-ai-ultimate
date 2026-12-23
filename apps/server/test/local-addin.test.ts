import { X509Certificate } from 'node:crypto';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import { afterAll, describe, expect, it } from 'vitest';
import { PairingStore } from '../src/lib/pairing.js';
import { addinManifest, certInfo, createLocalhostCert, startLocalServer, type LocalServer } from '../src/local/local-server.js';

const JWT = 'local-secret-local-secret-local-secret-02';
const AIKEY = Buffer.alloc(32, 7).toString('base64');
const NON_LOOPBACK = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address;

/** Gọi HTTPS tin cậy đúng chứng chỉ localhost vừa tạo (giống PowerPoint sau khi chứng chỉ được thêm vào kho Root). */
function req(url: string, ca: string, method = 'GET', body?: unknown): Promise<{ status: number; body: Record<string, unknown> & { error?: { code: string } } }> {
  return new Promise((resolve, reject) => {
    const r = https.request(url, { method, ca, headers: body ? { 'content-type': 'application/json' } : {} }, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: d.startsWith('{') ? JSON.parse(d) : { text: d } }));
    });
    r.on('error', reject);
    r.end(body ? JSON.stringify(body) : undefined);
  });
}

describe('PowerPoint Add-in trên chính máy này (chế độ máy này)', () => {
  let s: LocalServer | null = null;
  afterAll(async () => s?.close());

  it('chứng chỉ localhost do CA riêng ký; CA chỉ được ký localhost và không giữ khóa riêng', async () => {
    const c = await createLocalhostCert();
    const [leafPem, caPem] = c.certPem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g)!;
    const leaf = new X509Certificate(leafPem!);
    const ca = new X509Certificate(caPem!);
    expect(leaf.ca).toBe(false);
    expect(leaf.subjectAltName).toContain('DNS:localhost');
    expect(leaf.subjectAltName).toContain('IP Address:127.0.0.1');
    expect(leaf.checkHost('localhost')).toBe('localhost');
    expect(leaf.checkHost('evil.example.com')).toBeUndefined();
    expect(leaf.keyUsage).toContain('1.3.6.1.5.5.7.3.1');
    expect(leaf.checkIssued(ca)).toBe(true);
    expect(leaf.verify(ca.publicKey)).toBe(true);
    expect(ca.ca).toBe(true);
    expect(ca.fingerprint.replace(/:/g, '')).toBe(c.thumbprint);
    expect(new X509Certificate(c.caPem).fingerprint).toBe(ca.fingerprint);
    // Name Constraints (2.5.29.30) có trong CA: dù khóa bị lộ cũng không ký được tên miền khác.
    const der = ca.raw.toString('hex');
    expect(der).toContain('551d1e'); // OID 2.5.29.30
    expect(der).toContain(Buffer.from('localhost').toString('hex'));
    // Kết quả chỉ chứa khóa riêng của chứng chỉ localhost — không có khóa của CA.
    expect(c.keyPem.match(/BEGIN PRIVATE KEY/g)).toHaveLength(1);
    expect(certInfo(c.certPem)).toMatchObject({ thumbprint: c.thumbprint });
    expect(certInfo(c.certPem)!.notAfter.getTime()).toBeGreaterThan(Date.now() + 700 * 86400_000);
  });

  it('mã ghép nối: dùng một lần, sai 5 lần thì hủy, hết hạn', () => {
    const p = new PairingStore(60_000, 5);
    expect(p.consume('123456')).toBe('none');
    const { code } = p.issue();
    expect(code).toMatch(/^\d{6}$/);
    expect(p.consume(code)).toBe('ok');
    expect(p.consume(code)).toBe('none');
    const b = p.issue().code;
    const wrong = b === '000000' ? '000001' : '000000';
    for (let i = 0; i < 4; i++) expect(p.consume(wrong)).toBe('bad');
    expect(p.consume(wrong)).toBe('bad');
    expect(p.consume(b)).toBe('none');
    const short = new PairingStore(-1);
    expect(short.consume(short.issue().code)).toBe('none');
  });

  it('cổng HTTPS chỉ nghe trên máy này; task pane + đăng nhập bằng mã ghép nối', async () => {
    const cert = await createLocalhostCert();
    s = await startLocalServer({ port: 0, jwtSecret: JWT, aiKeysEncryptionKey: AIKEY, addinTls: { certPem: cert.certPem, keyPem: cert.keyPem, port: 0 } });
    await s.ensureTeacher('Thầy Nam', 'mat-khau-tu-sinh-0123456789-abcdef');
    expect(s.addinError).toBeNull();
    expect(s.addinBaseUrl).toMatch(/^https:\/\/localhost:\d+$/);
    const base = s.addinBaseUrl!;
    const health = await req(`${base}/api/health`, cert.caPem);
    expect(health.status).toBe(200);

    // Không lộ ra mạng LAN: điện thoại/máy khác không kết nối được cổng HTTPS này.
    if (NON_LOOPBACK) {
      const port = Number(new URL(base).port);
      const reachable = await new Promise<boolean>((resolve) => {
        const sock = net.connect({ host: NON_LOOPBACK, port, timeout: 1500 }, () => (sock.destroy(), resolve(true)));
        sock.on('error', () => resolve(false));
        sock.on('timeout', () => (sock.destroy(), resolve(false)));
      });
      expect(reachable).toBe(false);
    }

    // Chưa có mã → 401 pairing_expired; mã sai → 401; mã đúng → phiên của giáo viên trên máy; dùng lại → hết hạn.
    expect((await req(`${base}/api/auth/pair`, cert.caPem, 'POST', { code: '123456' })).body.error?.code).toBe('pairing_expired');
    const { code } = s.newPairingCode();
    const bad = code === '000000' ? '000001' : '000000';
    const r1 = await req(`${base}/api/auth/pair`, cert.caPem, 'POST', { code: bad });
    expect([r1.status, r1.body.error?.code]).toEqual([401, 'pairing_invalid']);
    const ok = await req(`${base}/api/auth/pair`, cert.caPem, 'POST', { code });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ user: { fullName: 'Thầy Nam', role: 'teacher' } });
    const again = await req(`${base}/api/auth/pair`, cert.caPem, 'POST', { code });
    expect(again.body.error?.code).toBe('pairing_expired');

    // Manifest trỏ đúng địa chỉ HTTPS trên máy.
    const xml = addinManifest(base);
    expect(xml).toContain(`<SourceLocation DefaultValue="${base}/addin/index.html"/>`);
  });
});
