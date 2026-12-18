import type { AuthResponse, PublicUser } from '@edu/shared';
import type { LocalDb } from './local-db.js';
import type { SecureStore } from './secure-store.js';

export interface ApiResult<T = unknown> {
  ok: boolean;
  status: number;
  data?: T;
  error?: { code: string; message: string; details?: unknown };
}

/**
 * Máy chủ mặc định: EDU_SERVER_URL lúc chạy (kiểm thử) > EDU_DEFAULT_SERVER_URL gắn lúc build (bản phát hành cho trường,
 * tsup thay bằng chuỗi cố định) > máy cục bộ. Giáo viên vẫn đổi được trong màn hình đăng nhập.
 */
export const DEFAULT_SERVER_URL = process.env.EDU_SERVER_URL || process.env.EDU_DEFAULT_SERVER_URL || 'http://localhost:8787';

/** Chỉ cho phép HTTP với máy cục bộ/mạng LAN; còn lại bắt buộc HTTPS. */
export function validateServerUrl(raw: string): string {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new Error('Địa chỉ máy chủ không hợp lệ.');
  }
  const local = /^(localhost|127\.0\.0\.1|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) throw new Error('Máy chủ Internet bắt buộc dùng HTTPS.');
  return u.origin;
}

/**
 * Client HTTP chạy trong main process. Access/refresh token không bao giờ được chuyển sang renderer.
 */
export class ApiClient {
  private accessToken: string | null = null;
  private accessExp = 0;
  private refreshing: Promise<boolean> | null = null;
  onSessionChange: (user: PublicUser | null) => void = () => undefined;

  constructor(private db: LocalDb, private secure: SecureStore) {}

  /** Chế độ lớp học trên máy này: địa chỉ máy chủ nhúng (http://127.0.0.1:<cổng>), ưu tiên hơn cấu hình. */
  localUrl: string | null = null;

  get serverUrl(): string {
    return this.localUrl ?? this.db.get<string>('serverUrl') ?? DEFAULT_SERVER_URL;
  }
  setServerUrl(url: string) {
    const v = validateServerUrl(url);
    if (v !== this.serverUrl) this.clearSession();
    this.db.set('serverUrl', v);
    return v;
  }
  get cachedUser(): PublicUser | null {
    return this.db.get<PublicUser>('session.user');
  }
  get hasRefreshToken() {
    return !!this.secure.get('refreshToken');
  }

  private saveSession(r: AuthResponse) {
    this.accessToken = r.accessToken;
    this.accessExp = Date.parse(r.accessTokenExpiresAt);
    this.secure.set('refreshToken', r.refreshToken);
    this.db.set('session.user', r.user);
    this.onSessionChange(r.user);
  }
  clearSession() {
    this.accessToken = null;
    this.accessExp = 0;
    this.secure.delete('refreshToken');
    this.db.delete('session.user');
    this.onSessionChange(null);
  }

  private async raw<T>(method: string, path: string, body?: unknown, token?: string | null, timeoutMs = 20_000): Promise<ApiResult<T>> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(this.serverUrl + path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: ctrl.signal,
      });
      const text = await res.text();
      let json: unknown = undefined;
      try {
        json = text ? JSON.parse(text) : undefined;
      } catch {
        /* phản hồi không phải JSON */
      }
      if (!res.ok) {
        const err = (json as { error?: ApiResult['error'] } | undefined)?.error ?? { code: `http_${res.status}`, message: `Lỗi máy chủ (${res.status})` };
        return { ok: false, status: res.status, error: err };
      }
      return { ok: true, status: res.status, data: json as T };
    } catch (e) {
      const aborted = (e as Error).name === 'AbortError';
      return {
        ok: false,
        status: 0,
        error: { code: aborted ? 'timeout' : 'network_error', message: aborted ? 'Máy chủ không phản hồi (quá thời gian).' : 'Không kết nối được máy chủ. Kiểm tra Internet hoặc địa chỉ máy chủ.' },
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async login(email: string, password: string) {
    const r = await this.raw<AuthResponse>('POST', '/api/auth/login', { email, password });
    if (r.ok && r.data) this.saveSession(r.data);
    return r.ok ? { ok: true, status: r.status, data: r.data!.user } : r;
  }
  async register(input: { email: string; password: string; fullName: string; school?: string }) {
    const r = await this.raw<AuthResponse>('POST', '/api/auth/register', input);
    if (r.ok && r.data) this.saveSession(r.data);
    return r.ok ? { ok: true, status: r.status, data: r.data!.user } : r;
  }
  async logout() {
    const rt = this.secure.get('refreshToken');
    if (rt) await this.raw('POST', '/api/auth/logout', { refreshToken: rt }, null, 5000);
    this.clearSession();
  }

  /** Làm mới access token. Trả false nếu mất phiên (đã xóa) hoặc lỗi mạng (giữ phiên). */
  private async refresh(): Promise<boolean> {
    if (this.refreshing) return this.refreshing;
    this.refreshing = (async () => {
      const rt = this.secure.get('refreshToken');
      if (!rt) return false;
      const r = await this.raw<AuthResponse>('POST', '/api/auth/refresh', { refreshToken: rt });
      if (r.ok && r.data) {
        this.saveSession(r.data);
        return true;
      }
      if (r.status === 401 || r.status === 403) this.clearSession();
      return false;
    })().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  async request<T = unknown>(method: string, path: string, body?: unknown): Promise<ApiResult<T>> {
    if (!/^\/api\/[\w\-/?=&.%:]*$/.test(path)) return { ok: false, status: 0, error: { code: 'bad_path', message: 'Đường dẫn API không hợp lệ' } };
    if (!this.accessToken || Date.now() > this.accessExp - 30_000) {
      if (!(await this.refresh()) && !this.accessToken) {
        if (!this.hasRefreshToken) return { ok: false, status: 401, error: { code: 'unauthorized', message: 'Vui lòng đăng nhập.' } };
      }
    }
    const timeout = requestTimeoutMs(method, path);
    let r = await this.raw<T>(method, path, body, this.accessToken, timeout);
    if (r.status === 401 && (await this.refresh())) r = await this.raw<T>(method, path, body, this.accessToken, timeout);
    return r;
  }

  /** Access token còn hạn cho kết nối WebSocket (chỉ dùng trong main process, không gửi sang renderer). */
  async socketToken(): Promise<string | null> {
    if (!this.accessToken || Date.now() > this.accessExp - 60_000) await this.refresh();
    return this.accessToken;
  }

  /** Tải nội dung dạng văn bản (vd. CSV) từ API đã xác thực. */
  async requestText(path: string): Promise<ApiResult<string>> {
    if (!/^\/api\/[\w\-/.]*$/.test(path)) return { ok: false, status: 0, error: { code: 'bad_path', message: 'Đường dẫn API không hợp lệ' } };
    const token = await this.socketToken();
    if (!token) return { ok: false, status: 401, error: { code: 'unauthorized', message: 'Vui lòng đăng nhập.' } };
    try {
      const res = await fetch(this.serverUrl + path, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) });
      const text = await res.text();
      if (!res.ok) {
        let err = { code: `http_${res.status}`, message: `Lỗi máy chủ (${res.status})` };
        try {
          err = (JSON.parse(text) as { error: typeof err }).error ?? err;
        } catch {
          /* không phải JSON */
        }
        return { ok: false, status: res.status, error: err };
      }
      return { ok: true, status: res.status, data: text };
    } catch {
      return { ok: false, status: 0, error: { code: 'network_error', message: 'Không kết nối được máy chủ.' } };
    }
  }

  publicRequest<T = unknown>(method: string, path: string) {
    return this.raw<T>(method, path, undefined, null, 8000);
  }
}

/**
 * Thời gian chờ: thao tác AI (soạn giáo án, sinh + kiểm chứng câu hỏi, đọc ảnh) với mô hình thật có thể mất vài phút
 * (máy chủ còn tự thử lại/chuyển nhà cung cấp dự phòng), nên được chờ tối đa 10 phút; các API khác 20 giây.
 */
export function requestTimeoutMs(method: string, path: string): number {
  return method.toUpperCase() === 'POST' && path.startsWith('/api/ai/') ? 600_000 : 20_000;
}
