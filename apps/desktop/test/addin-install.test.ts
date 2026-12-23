import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AddinInstaller, LOCAL_ADDIN_ID, WEF_DEVELOPER_KEY } from '../electron/addin-install';

/** Giả lập reg.exe và certutil.exe của Windows (registry + kho chứng chỉ trong bộ nhớ). */
function fakeWindows({ userAcceptsCert = true } = {}) {
  const reg = new Map<string, string>();
  const store = new Set<string>();
  const calls: string[][] = [];
  let pendingCert: string | null = null;
  const runner = async (file: string, args: string[]) => {
    calls.push([file, ...args]);
    if (file === 'reg') {
      const [op, key, , name] = args;
      const id = `${key}\\${name}`;
      if (op === 'add') return reg.set(id, args[args.indexOf('/d') + 1]!), { code: 0, stdout: 'The operation completed successfully.', stderr: '' };
      if (op === 'query') return reg.has(id) ? { code: 0, stdout: `    ${name}    REG_SZ    ${reg.get(id)}`, stderr: '' } : { code: 1, stdout: '', stderr: 'ERROR: unable to find' };
      if (op === 'delete') return reg.delete(id), { code: 0, stdout: '', stderr: '' };
    }
    if (file === 'certutil') {
      const [, op, , arg] = args;
      if (op === '-verifystore') return store.has(arg!) ? { code: 0, stdout: 'ok', stderr: '' } : { code: 1, stdout: 'Cannot find object or property. 0x80092004', stderr: '' };
      if (op === '-addstore') {
        if (!userAcceptsCert) return { code: 1, stdout: 'CertUtil: The operation was canceled by the user. 0x800704c7', stderr: '' };
        if (pendingCert) store.add(pendingCert);
        return { code: 0, stdout: '', stderr: '' };
      }
      if (op === '-delstore') return store.delete(arg!), { code: 0, stdout: '', stderr: '' };
    }
    return { code: 1, stdout: '', stderr: 'unknown' };
  };
  return { reg, store, calls, runner, willImport: (t: string) => (pendingCert = t) };
}

describe('Cài PowerPoint Add-in một chạm (Windows)', () => {
  it('ghi manifest https://localhost, đăng ký HKCU WEF\\Developer, tin cậy chứng chỉ; gỡ sạch', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'edu-addin-'));
    const w = fakeWindows();
    const inst = new AddinInstaller(dir, { runner: w.runner, platform: 'win32' });
    w.willImport('ABC123');
    const r = await inst.install('https://localhost:47873', '-----BEGIN CERTIFICATE-----\nx\n-----END CERTIFICATE-----\n', 'ABC123');
    expect(r.certTrusted).toBe(true);
    expect(w.reg.get(`${WEF_DEVELOPER_KEY}\\${LOCAL_ADDIN_ID}`)).toBe(inst.manifestPath);
    const xml = await readFile(inst.manifestPath, 'utf8');
    expect(xml).toContain('<SourceLocation DefaultValue="https://localhost:47873/addin/index.html"/>');
    expect(xml).toContain(`<Id>${LOCAL_ADDIN_ID}</Id>`);
    expect(w.calls).toContainEqual(['certutil', '-user', '-addstore', 'Root', path.join(dir, 'edu-localhost.cer')]);
    // Chỉ tài khoản người dùng hiện tại, không cần quyền quản trị: không dùng HKLM hay kho LocalMachine.
    expect(w.calls.flat().join(' ')).not.toMatch(/HKLM|-enterprise|LocalMachine/);
    const st = await inst.status({ url: 'https://localhost:47873', thumbprint: 'ABC123' });
    expect(st).toMatchObject({ supported: true, registered: true, certTrusted: true, url: 'https://localhost:47873/addin/' });

    // Cài lại khi chứng chỉ đã tin cậy: không hỏi lại Windows.
    const before = w.calls.filter((c) => c[2] === '-addstore').length;
    await inst.install('https://localhost:47874', 'pem', 'ABC123');
    expect(w.calls.filter((c) => c[2] === '-addstore').length).toBe(before);
    expect(await readFile(inst.manifestPath, 'utf8')).toContain('https://localhost:47874/addin/');

    await inst.uninstall('ABC123');
    expect(w.reg.size).toBe(0);
    expect(w.store.size).toBe(0);
    expect(await inst.status({ url: 'https://localhost:47873', thumbprint: 'ABC123' })).toMatchObject({ registered: false, certTrusted: false });
  });

  it('giáo viên từ chối tin cậy chứng chỉ → báo rõ, không giả vờ đã cài xong', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'edu-addin-'));
    const w = fakeWindows({ userAcceptsCert: false });
    const inst = new AddinInstaller(dir, { runner: w.runner, platform: 'win32' });
    await expect(inst.install('https://localhost:47873', 'pem', 'DEF456')).rejects.toThrow(/từ chối tin cậy chứng chỉ/);
    expect((await inst.status({ url: 'https://localhost:47873', thumbprint: 'DEF456' })).certTrusted).toBe(false);
  });

  it('không phải Windows / chưa bật lớp học trên máy: không cài, nêu lý do', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'edu-addin-'));
    const mac = new AddinInstaller(dir, { runner: fakeWindows().runner, platform: 'darwin' });
    expect((await mac.status({ url: 'https://localhost:1', thumbprint: 'X' })).reason).toMatch(/chỉ có trên Windows/);
    await expect(mac.install('https://localhost:1', 'pem', 'X')).rejects.toThrow(/chỉ có trên Windows/);
    const win = new AddinInstaller(dir, { runner: fakeWindows().runner, platform: 'win32' });
    expect(await win.status({ url: null, thumbprint: null })).toMatchObject({ supported: false, reason: expect.stringMatching(/HTTPS/) });
  });
});
