import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { certInfo, createLocalhostCert, startLocalServer, LOCAL_TEACHER_EMAIL, type LanAddress, type LocalServer } from '@edu/server/local';
import type { LocalDb } from './local-db.js';
import type { SecureStore } from './secure-store.js';

export interface LocalPaths {
  userData: string;
  /** Thư mục chứa pglite/ (lõi WASM), migrations/, student-web/ của bản đóng gói. undefined => chạy từ mã nguồn. */
  resourcesDir?: string;
  /** Ứng dụng đã đóng gói (bản cài): tắt các tùy chọn chỉ dành cho kiểm thử. */
  packaged?: boolean;
}

export interface LocalStatus {
  running: boolean;
  port: number | null;
  /** Địa chỉ học sinh mở trên điện thoại (không gồm /join). */
  studentBaseUrl: string | null;
  addresses: LanAddress[];
  /** Địa chỉ giáo viên chọn (khi máy có nhiều mạng). */
  preferredAddress: string | null;
  error: string | null;
}

/**
 * Máy chủ lớp học chạy NGAY TRONG ứng dụng của giáo viên: CSDL PostgreSQL nhúng (PGlite) trong thư mục dữ liệu của
 * ứng dụng, nghe trên mọi card mạng ở cổng 8787 để điện thoại học sinh cùng Wi-Fi quét QR vào lớp.
 * Bí mật của máy chủ (khóa ký phiên, khóa mã hóa API key AI, mật khẩu tài khoản giáo viên) sinh ngẫu nhiên một lần,
 * cất bằng safeStorage (Windows DPAPI), không bao giờ gửi sang giao diện.
 */
export class LocalClassroom {
  private server: LocalServer | null = null;
  private starting: Promise<LocalServer> | null = null;
  private lastError: string | null = null;

  constructor(private db: LocalDb, private secure: SecureStore, private paths: LocalPaths) {}

  /** Bí mật bền vững: safeStorage nếu hệ điều hành hỗ trợ, nếu không thì tệp chỉ chủ tài khoản đọc được (0600). */
  private secret(name: string, make: () => string): string {
    if (this.secure.available) {
      const v = this.secure.get(`local.${name}`);
      if (v) return v;
      const n = make();
      this.secure.set(`local.${name}`, n);
      return n;
    }
    const file = join(this.paths.userData, 'local-secrets.json');
    const all: Record<string, string> = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>) : {};
    if (!all[name]) {
      all[name] = make();
      writeFileSync(file, JSON.stringify(all), { mode: 0o600 });
      chmodSync(file, 0o600);
    }
    return all[name]!;
  }

  private getSecret(name: string): string | null {
    if (this.secure.available) return this.secure.get(`local.${name}`) ?? null;
    const file = join(this.paths.userData, 'local-secrets.json');
    return existsSync(file) ? ((JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>)[name] ?? null) : null;
  }
  private setSecret(name: string, v: string) {
    if (this.secure.available) return this.secure.set(`local.${name}`, v);
    const file = join(this.paths.userData, 'local-secrets.json');
    const all: Record<string, string> = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>) : {};
    all[name] = v;
    writeFileSync(file, JSON.stringify(all), { mode: 0o600 });
    chmodSync(file, 0o600);
  }

  /**
   * Chứng chỉ HTTPS localhost cho PowerPoint Add-in: sinh một lần trên máy (khóa riêng cất bằng safeStorage),
   * làm mới khi còn dưới 30 ngày. Đổi chứng chỉ => phải bấm "Cài vào PowerPoint" lại để Windows tin cậy chứng chỉ mới.
   */
  private async addinCert(): Promise<{ certPem: string; keyPem: string; thumbprint: string }> {
    const certPem = this.db.get<string>('local.addinCert');
    const keyPem = this.getSecret('addinKey');
    const info = certPem ? certInfo(certPem) : null;
    if (certPem && keyPem && info && info.notAfter.getTime() - Date.now() > 30 * 86400_000) return { certPem, keyPem, thumbprint: info.thumbprint };
    const c = await createLocalhostCert();
    this.setSecret('addinKey', c.keyPem);
    this.db.set('local.addinCert', c.certPem);
    return c;
  }
  /** Chứng chỉ CA của add-in (PEM công khai + thumbprint) và địa chỉ HTTPS; url null nếu máy chủ chưa chạy. */
  addinInfo(): { url: string | null; caPem: string | null; thumbprint: string | null; error: string | null } {
    const certPem = this.db.get<string>('local.addinCert');
    const info = certPem ? certInfo(certPem) : null;
    return {
      url: this.server?.addinBaseUrl ?? null,
      caPem: info?.caPem ?? null,
      thumbprint: info?.thumbprint ?? null,
      error: this.server?.addinError ?? null,
    };
  }
  newPairingCode() {
    if (!this.server) throw new Error('Lớp học trên máy này chưa chạy.');
    return this.server.newPairingCode();
  }

  get preferredAddress(): string | null {
    return this.db.get<string>('local.address');
  }
  setPreferredAddress(address: string | null) {
    if (address) this.db.set('local.address', address);
    else this.db.delete('local.address');
  }
  get teacherName(): string {
    return this.db.get<string>('local.teacherName') ?? 'Giáo viên';
  }
  set teacherName(v: string) {
    this.db.set('local.teacherName', v.trim().slice(0, 120) || 'Giáo viên');
  }
  get port(): number {
    return this.db.get<number>('local.port') ?? 8787;
  }

  status(): LocalStatus {
    const s = this.server;
    return {
      running: !!s,
      port: s?.port ?? null,
      studentBaseUrl: s?.studentBaseUrl() ?? null,
      addresses: s?.addresses() ?? [],
      preferredAddress: this.preferredAddress,
      error: this.lastError,
    };
  }

  /** Khởi động (một lần) và trả về thông tin đăng nhập của tài khoản giáo viên trên máy. */
  async start(): Promise<{ url: string; email: string; password: string }> {
    if (!this.server) {
      this.starting ??= this.boot().finally(() => (this.starting = null));
      this.server = await this.starting;
    }
    const password = this.secret('teacherPassword', () => randomBytes(24).toString('base64url'));
    await this.server.ensureTeacher(this.teacherName, password);
    return { url: this.server.localUrl, email: LOCAL_TEACHER_EMAIL, password };
  }

  private async boot(): Promise<LocalServer> {
    const r = this.paths.resourcesDir;
    try {
      const s = await startLocalServer({
        dataDir: join(this.paths.userData, 'classroom-db'),
        pgliteAssetsDir: r ? join(r, 'pglite') : undefined,
        migrationsDir: r ? join(r, 'migrations') : undefined,
        studentWebDir: r ? join(r, 'student-web') : undefined,
        addinWebDir: r ? join(r, 'powerpoint-addin') : undefined,
        addinTls: await this.addinCert()
          .then((c) => ({ certPem: c.certPem, keyPem: c.keyPem, port: Number(process.env.EDU_ADDIN_PORT) || 47873 }))
          .catch((e: Error) => (console.log(`[addin] không tạo được chứng chỉ: ${e.message}`), undefined)),
        port: Number(process.env.EDU_LOCAL_PORT) || this.port,
        jwtSecret: this.secret('jwtSecret', () => randomBytes(48).toString('base64url')),
        aiKeysEncryptionKey: this.secret('aiKeysKey', () => randomBytes(32).toString('base64')),
        preferredAddress: () => this.preferredAddress ?? undefined,
        log: (m) => console.log(m),
        // Kiểm thử từ mã nguồn: máy chủ AI giả lập. Bản cài (đã đóng gói) bỏ qua biến này.
        openaiBaseUrl: this.paths.packaged === false ? process.env.EDU_DEV_OPENAI_BASE_URL || undefined : undefined,
      });
      this.lastError = null;
      return s;
    } catch (err) {
      this.lastError = (err as Error).message;
      throw err;
    }
  }

  async stop() {
    const s = this.server;
    this.server = null;
    await s?.close();
  }
}
