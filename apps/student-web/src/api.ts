import type { StudentAnswer, StudentQuestion } from '@edu/ai-engine';

export type { StudentAnswer, StudentQuestion };

export interface SessionInfo { title: string; mode: 'roster' | 'open'; className: string | null }
export interface JoinResult { token: string; participantId: string; displayName: string; sessionId: string }
export interface PlayState {
  session: { title: string; status: 'open' | 'ended' };
  me: { id: string; displayName: string };
  total: number;
  question: null | {
    id: string;
    seq: number;
    status: 'pending' | 'open' | 'closed';
    revealed: boolean;
    points: number;
    content: StudentQuestion;
    myAnswer: StudentAnswer | null;
    result: null | { score: number | null; maxScore: number; isCorrect: boolean | null; answered: boolean; correctAnswer: string; explanation: string };
  };
  summary: null | { score: number; maxScore: number; answered: number; questions: number; pendingManual: number };
}

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

async function call<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { 'X-Participant-Token': token } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, 'network', 'Không kết nối được máy chủ. Kiểm tra Wi-Fi/mạng rồi thử lại.');
  }
  const data = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
  if (!res.ok) throw new ApiError(res.status, data?.error?.code ?? 'error', data?.error?.message ?? `Lỗi máy chủ (${res.status})`);
  return data as T;
}

export const api = {
  session: (code: string) => call<SessionInfo>('GET', `/api/play/session/${encodeURIComponent(code)}`),
  join: (b: { code: string; name?: string; studentCode?: string }) => call<JoinResult>('POST', '/api/play/join', b),
  state: (token: string) => call<PlayState>('GET', '/api/play/state', undefined, token),
  answer: (token: string, questionId: string, answer: StudentAnswer) => call<PlayState>('POST', '/api/play/answer', { questionId, answer }, token),
};

/** Lưu phiên đã vào trên thiết bị (tải lại trang không phải nhập lại). */
const KEY = 'edu-live-join';
export interface Saved { code: string; token: string; displayName: string }
export const saved = {
  get(): Saved | null {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
      return v && typeof v.token === 'string' ? v : null;
    } catch {
      return null;
    }
  },
  set(v: Saved) {
    localStorage.setItem(KEY, JSON.stringify(v));
  },
  clear() {
    localStorage.removeItem(KEY);
  },
};

/**
 * Nhận thông báo thay đổi qua WebSocket; nếu không kết nối được thì hỏi lại định kỳ (polling) mỗi 4 giây.
 * Trả về hàm hủy.
 */
export function subscribe(token: string, onChange: () => void, onStatus: (s: 'live' | 'polling') => void, onKicked: () => void): () => void {
  let ws: WebSocket | null = null;
  let stopped = false;
  let poll: number | undefined;
  let retry: number | undefined;
  let attempts = 0;
  const startPolling = () => {
    onStatus('polling');
    if (poll === undefined) poll = window.setInterval(onChange, 4000);
  };
  const stopPolling = () => {
    if (poll !== undefined) window.clearInterval(poll);
    poll = undefined;
  };
  const connect = () => {
    if (stopped) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    try {
      ws = new WebSocket(`${proto}://${location.host}/ws/live`);
    } catch {
      startPolling();
      return;
    }
    ws.onopen = () => ws?.send(JSON.stringify({ type: 'auth', role: 'participant', token }));
    ws.onmessage = (m) => {
      const msg = JSON.parse(String(m.data)) as { type: string; kind?: string };
      if (msg.type === 'ready') {
        attempts = 0;
        stopPolling();
        onStatus('live');
        onChange();
      } else if (msg.type === 'event') {
        if (msg.kind === 'kicked') onKicked();
        else onChange();
      }
    };
    ws.onclose = (e) => {
      ws = null;
      if (stopped) return;
      if (e.code === 4004 || e.code === 4001) return onKicked();
      startPolling();
      attempts++;
      retry = window.setTimeout(connect, Math.min(30_000, 1000 * 2 ** Math.min(attempts, 5)));
    };
  };
  connect();
  return () => {
    stopped = true;
    stopPolling();
    if (retry !== undefined) window.clearTimeout(retry);
    ws?.close();
  };
}
