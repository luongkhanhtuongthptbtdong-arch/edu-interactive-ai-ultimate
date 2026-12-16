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

export type Local<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };

export interface ExtractedDoc { fileName: string; kind: string; text: string; chars: number; truncated: boolean; pages?: number; warning?: string }

export interface BankItem<Q = import('@edu/ai-engine').Question> {
  id: string; subject: string; grade: number; chapter: string; lesson: string; tags: string; source: string; createdAt: string; updatedAt: string; question: Q;
}

export interface EduBridge {
  pickAndExtractDocument(): Promise<Local<ExtractedDoc | null>>;
  lessons: {
    list(): Promise<Local<{ id: string; title: string; subject: string; grade: number; topic: string; updated_at: string }[]>>;
    get(id: string): Promise<Local<{ id: string; title: string; subject: string; grade: number; topic: string; content: import('@edu/ai-engine').LessonPlan; source: string | null } | null>>;
    save(input: unknown): Promise<Local<string>>;
    delete(id: string): Promise<Local<void>>;
  };
  questions: {
    list(filter?: unknown): Promise<Local<BankItem[]>>;
    facets(): Promise<Local<{ subjects: { subject: string; n: number }[]; chapters: { subject: string; grade: number; chapter: string }[]; total: number }>>;
    save(items: unknown): Promise<Local<string[]>>;
    delete(ids: string[]): Promise<Local<void>>;
    exportFile(filter?: unknown): Promise<Local<{ path: string; count: number } | null>>;
    importFile(): Promise<Local<{ imported: number; errors: { index: number; message: string }[] } | null>>;
  };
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

/** Gọi kho cục bộ, ném lỗi nếu thất bại. */
export async function local<T>(p: Promise<Local<T>>): Promise<T> {
  const r = await p;
  if (!r.ok) throw new Error(r.error.message);
  return r.data;
}

/** Gọi API, ném lỗi có thông điệp tiếng Việt nếu thất bại. */
export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await edu().request<T>(method, path, body);
  if (!r.ok) throw new Error(r.error?.message ?? 'Lỗi không xác định');
  return r.data as T;
}
