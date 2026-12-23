import type { Question } from '@edu/ai-engine';

/**
 * Gọi API máy chủ EDU INTERACTIVE từ task pane (cùng origin).
 * Token chỉ giữ trong bộ nhớ của task pane: đóng task pane là phải đăng nhập lại (không lưu mật khẩu/token xuống đĩa).
 */

export interface User { id: string; email: string; fullName: string; role: string }
export interface SessionSummary {
  id: string; title: string; joinCode: string; mode: 'roster' | 'open'; status: 'open' | 'ended'; className: string | null;
  participants: number; questions: number; createdAt: string;
}
export interface SessionQuestion {
  id: string; seq: number; question: Question; points: number; rightOrder: number[] | null;
  status: 'pending' | 'open' | 'closed'; revealed: boolean;
  stats: { answered: number; correct: number; pendingManual: number; avgScore: number | null };
}
export interface SessionDetail {
  id: string; title: string; joinCode: string; joinUrl: string; publicBaseUrlConfigured: boolean; status: 'open' | 'ended';
  currentQuestionId: string | null; questions: SessionQuestion[]; participants: { id: string; online: boolean }[];
}

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

let access: string | null = null;
let refresh: string | null = null;
let accessExp = 0;

const expOf = (jwt: string) => {
  try {
    return (JSON.parse(atob(jwt.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as { exp: number }).exp * 1000;
  } catch {
    return 0;
  }
};
function setTokens(t: { accessToken: string; refreshToken: string }) {
  access = t.accessToken;
  refresh = t.refreshToken;
  accessExp = expOf(t.accessToken);
}

async function raw<T>(method: string, path: string, body?: unknown, token?: string | null): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, 'network', 'Không kết nối được máy chủ EDU INTERACTIVE.');
  }
  const data = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
  if (!res.ok) throw new ApiError(res.status, data?.error?.code ?? 'error', data?.error?.message ?? `Lỗi máy chủ (${res.status})`);
  return data as T;
}

let refreshing: Promise<void> | null = null;
async function ensureAccess(): Promise<string> {
  if (access && Date.now() < accessExp - 60_000) return access;
  if (!refresh) throw new ApiError(401, 'unauthorized', 'Vui lòng đăng nhập.');
  refreshing ??= raw<{ accessToken: string; refreshToken: string }>('POST', '/api/auth/refresh', { refreshToken: refresh })
    .then(setTokens)
    .catch((e) => {
      access = refresh = null;
      throw e;
    })
    .finally(() => (refreshing = null));
  await refreshing;
  return access!;
}

async function authed<T>(method: string, path: string, body?: unknown): Promise<T> {
  return raw<T>(method, path, body, await ensureAccess());
}

export const api = {
  async login(email: string, password: string): Promise<User> {
    const r = await raw<{ accessToken: string; refreshToken: string; user: User }>('POST', '/api/auth/login', { email, password });
    setTokens(r);
    return r.user;
  },
  /** Chế độ "Lớp học trên máy này": đăng nhập bằng mã ghép nối 6 số hiện trong ứng dụng EDU. */
  async pair(code: string): Promise<User> {
    const r = await raw<{ accessToken: string; refreshToken: string; user: User }>('POST', '/api/auth/pair', { code });
    setTokens(r);
    return r.user;
  },
  async logout() {
    const t = refresh;
    access = refresh = null;
    if (t) await raw('POST', '/api/auth/logout', { refreshToken: t }).catch(() => undefined);
  },
  socketToken: ensureAccess,
  sessions: () => authed<{ sessions: SessionSummary[] }>('GET', '/api/live/sessions').then((r) => r.sessions),
  session: (id: string) => authed<SessionDetail>('GET', `/api/live/sessions/${encodeURIComponent(id)}`),
  act: (id: string, qid: string, action: 'open' | 'close' | 'reveal') =>
    authed<SessionDetail>('POST', `/api/live/sessions/${encodeURIComponent(id)}/questions/${encodeURIComponent(qid)}/${action}`),
};

/** Theo dõi phiên qua WebSocket (chỉ nhận thông báo "có thay đổi" rồi tải lại). Trả hàm dừng. */
export function watchSession(sessionId: string, onChange: () => void, onStatus: (s: 'live' | 'offline') => void): () => void {
  let ws: WebSocket | null = null;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const connect = async () => {
    if (stopped) return;
    let token: string;
    try {
      token = await ensureAccess();
    } catch {
      onStatus('offline');
      return;
    }
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/live`;
    ws = new WebSocket(url);
    ws.onopen = () => ws?.send(JSON.stringify({ type: 'auth', role: 'teacher', accessToken: token, sessionId }));
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data)) as { type: string };
      if (m.type === 'ready') onStatus('live');
      else onChange();
    };
    ws.onclose = () => {
      onStatus('offline');
      if (!stopped) timer = setTimeout(() => void connect(), 3000);
    };
  };
  void connect();
  return () => {
    stopped = true;
    clearTimeout(timer);
    ws?.close();
  };
}
