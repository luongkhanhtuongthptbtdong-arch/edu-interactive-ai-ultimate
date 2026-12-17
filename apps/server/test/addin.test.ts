import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { addinBaseUrlProblem, addinManifest, DEFAULT_ADDIN_ID } from '../src/routes/addin.js';
import { resolveAddinDir } from '../src/app.js';
import { setup } from './helpers.js';

/** Thứ tự phần tử con của OfficeApp (TaskPaneApp) theo tài liệu "manifest element ordering" của Microsoft. */
const OFFICEAPP_ORDER = ['Id', 'AlternateId', 'Version', 'ProviderName', 'DefaultLocale', 'DisplayName', 'Description', 'IconUrl', 'HighResolutionIconUrl', 'SupportUrl', 'AppDomains', 'Hosts', 'Requirements', 'DefaultSettings', 'Permissions', 'VersionOverrides'];

const topLevel = (xml: string) => [...xml.matchAll(/^ {2}<([A-Za-z]+)[\s>/]/gm)].map((m) => m[1]!);

describe('manifest PowerPoint Add-in', () => {
  const xml = addinManifest('https://edu.truong.vn/', DEFAULT_ADDIN_ID);

  it('XML hợp lệ về cú pháp, đúng thứ tự phần tử, mọi URL là HTTPS cùng miền', () => {
    const dir = mkdtempSync(join(tmpdir(), 'edu-addin-'));
    writeFileSync(join(dir, 'manifest.xml'), xml);
    expect(() => execFileSync('xmllint', ['--noout', join(dir, 'manifest.xml')], { stdio: 'pipe' })).not.toThrow();
    const order = topLevel(xml);
    const idx = order.map((n) => OFFICEAPP_ORDER.indexOf(n));
    expect(idx.every((v) => v >= 0)).toBe(true);
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
    expect(xml).toContain('xsi:type="TaskPaneApp"');
    expect(xml).toContain('<Host Name="Presentation"/>');
    expect(xml).toContain('<Host xsi:type="Presentation">');
    const urls = [...xml.matchAll(/DefaultValue="(https?:[^"]+)"/g)].map((m) => m[1]!);
    expect(urls.length).toBeGreaterThan(5);
    for (const u of urls) expect(u.startsWith('https://edu.truong.vn/addin/')).toBe(true);
    // Mọi resid được dùng đều có khai báo trong Resources.
    const used = new Set([...xml.matchAll(/resid="([^"]+)"/g)].map((m) => m[1]!));
    const declared = new Set([...xml.matchAll(/<bt:(?:Image|Url|String) id="([^"]+)"/g)].map((m) => m[1]!));
    for (const r of used) expect(declared.has(r)).toBe(true);
    // ShortStrings tối đa 125 ký tự theo lược đồ.
    for (const m of xml.matchAll(/<bt:ShortStrings>([\s\S]*?)<\/bt:ShortStrings>/g))
      for (const s of m[1]!.matchAll(/DefaultValue="([^"]*)"/g)) expect(s[1]!.length).toBeLessThanOrEqual(125);
  });

  it('chỉ chấp nhận PUBLIC_BASE_URL dạng HTTPS', () => {
    expect(addinBaseUrlProblem(undefined)).toMatch(/chưa đặt PUBLIC_BASE_URL/);
    expect(addinBaseUrlProblem('http://192.168.1.10:8787')).toMatch(/chỉ nạp add-in qua HTTPS/);
    expect(addinBaseUrlProblem('https://edu.truong.vn')).toBeNull();
  });
});

describe('phục vụ /addin', () => {
  const ctxs: Awaited<ReturnType<typeof setup>>[] = [];
  afterAll(async () => {
    for (const c of ctxs) await c.db.end();
  });

  it('manifest: 409 khi chưa có HTTPS, tải được khi đã cấu hình', async () => {
    const a = await setup({ PUBLIC_BASE_URL: 'http://10.0.0.5:8787' });
    ctxs.push(a);
    const r1 = await a.api.get('/addin/manifest.xml');
    expect(r1.status).toBe(409);
    expect(r1.text).toMatch(/HTTPS/);
    const b = await setup({ PUBLIC_BASE_URL: 'https://edu.truong.vn' });
    ctxs.push(b);
    const r2 = await b.api.get('/addin/manifest.xml');
    expect(r2.status).toBe(200);
    expect(r2.headers['content-type']).toMatch(/application\/xml/);
    expect(r2.text).toContain('<SourceLocation DefaultValue="https://edu.truong.vn/addin/index.html"/>');
  });

  it.skipIf(!resolveAddinDir())('task pane: CSP cho phép Office.js + nhúng trong Office trên web, bỏ X-Frame-Options', async () => {
    const t = ctxs[1]!;
    const r = await t.api.get('/addin/');
    expect(r.status).toBe(200);
    expect(r.text).toContain('https://appsforoffice.microsoft.com/lib/1/hosted/office.js');
    expect(r.headers['x-frame-options']).toBeUndefined();
    const csp = r.headers['content-security-policy'] as string;
    expect(csp).toContain("script-src 'self' https://appsforoffice.microsoft.com");
    expect(csp).toContain('frame-ancestors');
    expect(csp).toContain('https://*.officeapps.live.com');
    expect(csp).not.toContain("'unsafe-eval'");
    // Các đường dẫn khác vẫn giữ chống nhúng của helmet.
    const h = await t.api.get('/api/health');
    expect(h.headers['x-frame-options']).toBe('SAMEORIGIN');
    const icon = await t.api.get('/addin/icon-80.png');
    expect(icon.status).toBe(200);
    expect(icon.headers['content-type']).toBe('image/png');
  });
});
