/**
 * Kết nối WebSocket tới máy chủ cho màn hình điều khiển lớp học trực tiếp (chạy trong main process).
 * Access token chỉ nằm ở main process; renderer chỉ nhận sự kiện "có thay đổi" rồi tự tải lại qua REST.
 * Tự kết nối lại (lùi thời gian tăng dần) và làm mới token khi máy chủ đóng vì token hết hạn (mã 4001).
 */
export type LiveStatus = 'connecting' | 'live' | 'offline' | 'closed';
export interface LiveSocketDeps {
  serverUrl: () => string;
  token: () => Promise<string | null>;
  onEvent: (e: { sessionId: string; kind: string }) => void;
  onStatus: (s: { sessionId: string | null; status: LiveStatus; message?: string }) => void;
  /** Cho phép thay WebSocket khi kiểm thử. */
  WebSocketImpl?: typeof WebSocket;
}

export function wsUrlFor(serverUrl: string): string {
  const u = new URL(serverUrl);
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  u.pathname = '/ws/live';
  u.search = '';
  return u.toString();
}

export class LiveSocket {
  private ws: WebSocket | null = null;
  private sessionId: string | null = null;
  private retry: NodeJS.Timeout | null = null;
  private attempts = 0;
  constructor(private deps: LiveSocketDeps) {}

  watch(sessionId: string | null) {
    if (sessionId === this.sessionId) return;
    this.stop();
    this.sessionId = sessionId;
    this.attempts = 0;
    if (sessionId) void this.connect();
  }

  stop() {
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    const ws = this.ws;
    this.ws = null;
    const sid = this.sessionId;
    this.sessionId = null;
    if (ws) ws.close(1000, 'stop');
    if (sid) this.deps.onStatus({ sessionId: sid, status: 'closed' });
  }

  private schedule() {
    if (!this.sessionId) return;
    this.attempts++;
    const delay = Math.min(30_000, 1000 * 2 ** Math.min(this.attempts, 5));
    this.retry = setTimeout(() => void this.connect(), delay);
  }

  private async connect() {
    const sid = this.sessionId;
    if (!sid) return;
    this.deps.onStatus({ sessionId: sid, status: 'connecting' });
    const token = await this.deps.token();
    if (sid !== this.sessionId) return;
    if (!token) {
      this.deps.onStatus({ sessionId: sid, status: 'offline', message: 'Chưa đăng nhập hoặc mất phiên.' });
      return this.schedule();
    }
    const Impl = this.deps.WebSocketImpl ?? WebSocket;
    let ws: WebSocket;
    try {
      ws = new Impl(wsUrlFor(this.deps.serverUrl()));
    } catch (e) {
      this.deps.onStatus({ sessionId: sid, status: 'offline', message: (e as Error).message });
      return this.schedule();
    }
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', role: 'teacher', accessToken: token, sessionId: sid }));
    ws.onmessage = (m) => {
      let msg: { type?: string; kind?: string; sessionId?: string };
      try {
        msg = JSON.parse(String(m.data));
      } catch {
        return;
      }
      if (msg.type === 'ready') {
        this.attempts = 0;
        this.deps.onStatus({ sessionId: sid, status: 'live' });
        this.deps.onEvent({ sessionId: sid, kind: 'resync' });
      } else if (msg.type === 'event' && msg.sessionId === sid && typeof msg.kind === 'string') {
        this.deps.onEvent({ sessionId: sid, kind: msg.kind });
      }
    };
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (e.code === 4003) {
        this.deps.onStatus({ sessionId: sid, status: 'offline', message: 'Không có quyền theo dõi phiên này.' });
        return;
      }
      // 4001: token hết hạn => lần kết nối sau lấy token mới ngay.
      if (e.code === 4001) this.attempts = 0;
      this.deps.onStatus({ sessionId: sid, status: 'offline', message: 'Mất kết nối thời gian thực — đang kết nối lại…' });
      this.schedule();
    };
    ws.onerror = () => undefined;
  }
}
