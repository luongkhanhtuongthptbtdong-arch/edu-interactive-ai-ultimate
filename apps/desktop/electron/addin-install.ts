import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { addinManifest } from '@edu/server/local';

/** GUID riêng của add-in chạy trên chính máy giáo viên (khác GUID bản dùng máy chủ trường để hai bản không đè nhau). */
export const LOCAL_ADDIN_ID = '6f1d7a52-3c0e-4b8a-9e2f-5d4c1b7a9e31';
/**
 * Nơi PowerPoint (Microsoft 365 / Office 2016 trở lên, Windows) đọc các add-in nạp sẵn của người dùng: mỗi giá trị là
 * đường dẫn tới một tệp manifest. Cùng cơ chế với công cụ office-addin-dev-settings của Microsoft.
 */
export const WEF_DEVELOPER_KEY = 'HKCU\\Software\\Microsoft\\Office\\16.0\\WEF\\Developer';

export interface AddinStatus {
  supported: boolean;
  /** Lý do không cài được (không phải Windows, chưa bật Lớp học trên máy này...). */
  reason: string | null;
  /** Manifest đã đăng ký với PowerPoint. */
  registered: boolean;
  /** Chứng chỉ localhost đã được Windows tin cậy (kho Trusted Root của tài khoản người dùng). */
  certTrusted: boolean;
  /** Địa chỉ task pane, vd. https://localhost:47873/addin/ */
  url: string | null;
  manifestPath: string;
}

type Run = (file: string, args: string[]) => Promise<{ code: number; stdout: string; stderr: string }>;
const run: Run = (file, args) =>
  new Promise((resolve) =>
    execFile(file, args, { windowsHide: true, timeout: 120_000 }, (err, stdout, stderr) =>
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout: String(stdout), stderr: String(stderr) }),
    ),
  );

/**
 * Cài PowerPoint Add-in một chạm cho chế độ "Lớp học trên máy này":
 *  1. ghi manifest trỏ tới https://localhost:<cổng>/addin/ (máy chủ nhúng mở cổng HTTPS chỉ trên máy này);
 *  2. đăng ký manifest trong HKCU\…\WEF\Developer (chỉ tài khoản Windows hiện tại, không cần quyền quản trị);
 *  3. thêm chứng chỉ CA riêng của máy (chỉ ký được localhost, khóa riêng đã hủy) vào kho tin cậy của tài khoản người dùng — Windows hiện hộp
 *     thoại cảnh báo bảo mật để giáo viên xác nhận; từ chối thì add-in không mở được và ứng dụng báo rõ.
 * Gỡ: xóa giá trị registry và chứng chỉ (Windows cũng hỏi xác nhận khi xóa chứng chỉ).
 */
export class AddinInstaller {
  constructor(
    private dir: string,
    private opts: { registryKey?: string; runner?: Run; platform?: NodeJS.Platform } = {},
  ) {}

  get manifestPath() {
    return join(this.dir, 'edu-interactive-addin.xml');
  }
  private get certPath() {
    return join(this.dir, 'edu-localhost.cer');
  }
  private get key() {
    return this.opts.registryKey ?? WEF_DEVELOPER_KEY;
  }
  private get r() {
    return this.opts.runner ?? run;
  }
  private get windows() {
    return (this.opts.platform ?? process.platform) === 'win32';
  }

  /** Ghi (hoặc cập nhật khi cổng thay đổi) tệp manifest. PowerPoint đọc lại ở lần mở sau. */
  async writeManifest(baseUrl: string) {
    await mkdir(this.dir, { recursive: true });
    await writeFile(this.manifestPath, addinManifest(baseUrl, LOCAL_ADDIN_ID), 'utf8');
  }

  async registered(): Promise<boolean> {
    if (!this.windows) return false;
    const q = await this.r('reg', ['query', this.key, '/v', LOCAL_ADDIN_ID]);
    return q.code === 0 && q.stdout.includes(this.manifestPath);
  }

  async certTrusted(thumbprint: string): Promise<boolean> {
    if (!this.windows) return false;
    const q = await this.r('certutil', ['-user', '-verifystore', 'Root', thumbprint]);
    return q.code === 0;
  }

  async status(base: { url: string | null; thumbprint: string | null; reason?: string | null }): Promise<AddinStatus> {
    const reason = !this.windows
      ? 'Cài một chạm chỉ có trên Windows. Trên máy khác, dùng tệp manifest với PowerPoint trên web.'
      : (base.reason ?? (!base.url ? 'Máy chủ lớp học trên máy này chưa mở cổng HTTPS cho Add-in.' : null));
    return {
      supported: this.windows && !reason,
      reason,
      registered: await this.registered(),
      certTrusted: base.thumbprint ? await this.certTrusted(base.thumbprint) : false,
      url: base.url ? `${base.url}/addin/` : null,
      manifestPath: this.manifestPath,
    };
  }

  async install(baseUrl: string, caPem: string, thumbprint: string, { trustCert = true } = {}): Promise<{ certTrusted: boolean }> {
    if (!this.windows) throw new Error('Cài một chạm chỉ có trên Windows.');
    await this.writeManifest(baseUrl);
    const add = await this.r('reg', ['add', this.key, '/v', LOCAL_ADDIN_ID, '/t', 'REG_SZ', '/d', this.manifestPath, '/f']);
    if (add.code !== 0) throw new Error(`Không ghi được đăng ký add-in vào registry: ${(add.stderr || add.stdout).trim()}`);
    if (!trustCert || (await this.certTrusted(thumbprint))) return { certTrusted: await this.certTrusted(thumbprint) };
    await writeFile(this.certPath, caPem, 'utf8');
    // Windows hiện hộp thoại "Security Warning" — giáo viên bấm Yes để tin cậy chứng chỉ localhost của ứng dụng.
    const imp = await this.r('certutil', ['-user', '-addstore', 'Root', this.certPath]);
    const trusted = await this.certTrusted(thumbprint);
    if (!trusted)
      throw new Error(
        imp.code !== 0 && /cancel|hủy|0x800704c7/i.test(imp.stdout + imp.stderr)
          ? 'Thầy/cô đã từ chối tin cậy chứng chỉ, nên PowerPoint sẽ không mở được Add-in. Bấm "Cài vào PowerPoint" lần nữa và chọn "Yes".'
          : `Chưa thêm được chứng chỉ localhost vào Windows: ${(imp.stderr || imp.stdout).trim().slice(0, 300)}`,
      );
    return { certTrusted: true };
  }

  async uninstall(thumbprint: string | null): Promise<void> {
    if (!this.windows) throw new Error('Chỉ có trên Windows.');
    if (await this.registered()) {
      const del = await this.r('reg', ['delete', this.key, '/v', LOCAL_ADDIN_ID, '/f']);
      if (del.code !== 0) throw new Error(`Không xóa được đăng ký add-in: ${(del.stderr || del.stdout).trim()}`);
    }
    if (thumbprint && (await this.certTrusted(thumbprint))) await this.r('certutil', ['-user', '-delstore', 'Root', thumbprint]);
    if (existsSync(this.manifestPath)) await rm(this.manifestPath, { force: true });
    await rm(this.certPath, { force: true });
  }
}
