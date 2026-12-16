import type { LeasePayload, PublicUser } from '@edu/shared';

export interface ApiResult<T = unknown> {
  ok: boolean;
  status: number;
  data?: T;
  error?: { code: string; message: string; details?: unknown };
}

export type LicenseState =
  | { status: 'valid'; payload: LeasePayload; offlineRemainingMs: number; lastCheckAt: string | null; online: boolean }
  | { status: 'none' | 'invalid' | 'expired' | 'revoked' | 'offline_expired'; message: string; payload?: LeasePayload | null };

export interface AppInfo {
  version: string;
  platform: string;
  deviceName: string;
  deviceId: string;
  secureStorage: boolean;
  serverUrl: string;
}

export interface EduBridge {
  appInfo(): Promise<AppInfo>;
  setServerUrl(url: string): Promise<{ ok: boolean; url?: string; message?: string }>;
  serverHealth(): Promise<ApiResult<{ ok: boolean; version: string; db: boolean }>>;
  latestVersion(): Promise<ApiResult<{ latest: { version: string; release_notes: string; download_url: string | null } | null; updateAvailable: boolean; updateRequired: boolean }>>;
  session(): Promise<{ user: PublicUser | null; hasSession: boolean }>;
  login(email: string, password: string): Promise<ApiResult<PublicUser>>;
  register(input: { email: string; password: string; fullName: string; school?: string }): Promise<ApiResult<PublicUser>>;
  logout(): Promise<{ ok: boolean }>;
  request<T = unknown>(method: string, path: string, body?: unknown): Promise<ApiResult<T>>;
  licenseState(): Promise<LicenseState>;
  licenseCheckIn(): Promise<LicenseState>;
  activateLicense(key: string): Promise<ApiResult<LicenseState>>;
  getPref<T = unknown>(key: string): Promise<T | null>;
  setPref(key: string, value: unknown): Promise<boolean>;
  openExternal(url: string): Promise<boolean>;
  onSessionChanged(cb: (u: PublicUser | null) => void): () => void;
  onLicenseChanged(cb: (s: LicenseState) => void): () => void;
}

declare global {
  interface Window {
    edu: EduBridge;
  }
}

export const edu = (): EduBridge => {
  if (!window.edu) throw new Error('Ứng dụng phải chạy trong EDU INTERACTIVE Desktop (thiếu preload).');
  return window.edu;
};

/** Gọi API, ném lỗi có thông điệp tiếng Việt nếu thất bại. */
export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await edu().request<T>(method, path, body);
  if (!r.ok) throw new Error(r.error?.message ?? 'Lỗi không xác định');
  return r.data as T;
}
