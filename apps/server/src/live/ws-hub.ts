import type { Server as HttpServer, IncomingMessage } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { z } from 'zod';
import type { AppContext } from '../lib/context.js';
import { logger } from '../lib/logger.js';
import { participantFromToken } from '../routes/live.js';
import type { LiveEvent } from './bus.js';

/**
 * WebSocket /ws/live — chỉ đẩy thông báo "có thay đổi", không gửi dữ liệu bài làm/đáp án.
 * Khung đầu tiên phải là thông điệp xác thực trong 10 giây:
 *   giáo viên: {"type":"auth","role":"teacher","accessToken":"...","sessionId":"<uuid>"}
 *   học sinh : {"type":"auth","role":"participant","token":"..."}
 * Kết nối giáo viên tự đóng (mã 4001) khi access token hết hạn để client kết nối lại bằng token mới.
 */
const authMsg = z.discriminatedUnion('role', [
  z.object({ type: z.literal('auth'), role: z.literal('teacher'), accessToken: z.string().min(10).max(4000), sessionId: z.uuid() }),
  z.object({ type: z.literal('auth'), role: z.literal('participant'), token: z.string().min(10).max(100) }),
]);

interface Sub { sessionId: string; role: 'teacher' | 'participant'; participantId?: string }

export const WS_PATH = '/ws/live';

export function attachLiveHub(server: HttpServer, ctx: AppContext, opts: { maxConnections?: number } = {}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 });
  const subs = new Map<WebSocket, Sub>();
  const alive = new WeakSet<WebSocket>();
  const maxConn = opts.maxConnections ?? 3000;

  server.on('upgrade', (req: IncomingMessage, socket, head) => {
    const path = (req.url ?? '').split('?')[0];
    if (path !== WS_PATH) return; // để các handler khác (nếu có) xử lý
    if (wss.clients.size >= maxConn) {
      socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws) => {
    alive.add(ws);
    ws.on('pong', () => alive.add(ws));
    const authTimer = setTimeout(() => ws.close(4000, 'auth timeout'), 10_000);
    let expiryTimer: NodeJS.Timeout | undefined;
    ws.once('message', (raw) => {
      clearTimeout(authTimer);
      void (async () => {
        let msg: z.infer<typeof authMsg>;
        try {
          msg = authMsg.parse(JSON.parse(String(raw)));
        } catch {
          return ws.close(4000, 'bad auth message');
        }
        try {
          if (msg.role === 'teacher') {
            const claims = await ctx.tokens.verifyAccess(msg.accessToken);
            const own = await ctx.db.query(
              "SELECT 1 FROM live_sessions s JOIN users u ON u.id = s.teacher_id WHERE s.id = $1 AND s.teacher_id = $2 AND u.status = 'active'",
              [msg.sessionId, claims.sub],
            );
            if (!own.rowCount) return ws.close(4003, 'forbidden');
            const exp = decodeExp(msg.accessToken);
            if (exp) expiryTimer = setTimeout(() => ws.close(4001, 'token expired'), Math.max(1000, exp * 1000 - Date.now()));
            subs.set(ws, { sessionId: msg.sessionId, role: 'teacher' });
          } else {
            const p = await participantFromToken(ctx, msg.token);
            subs.set(ws, { sessionId: p.session_id, role: 'participant', participantId: p.id });
            ctx.live.connected(p.id, 1);
            ctx.live.emit({ sessionId: p.session_id, kind: 'participants', audience: 'teacher' });
          }
          if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type: 'ready' }));
        } catch {
          ws.close(4001, 'unauthorized');
        }
      })();
    });
    ws.on('close', () => {
      clearTimeout(authTimer);
      if (expiryTimer) clearTimeout(expiryTimer);
      const s = subs.get(ws);
      subs.delete(ws);
      if (s?.participantId) {
        ctx.live.connected(s.participantId, -1);
        ctx.live.emit({ sessionId: s.sessionId, kind: 'participants', audience: 'teacher' });
      }
    });
    ws.on('error', () => undefined);
  });

  const off = ctx.live.on((e: LiveEvent) => {
    const payload = JSON.stringify({ type: 'event', kind: e.kind, sessionId: e.sessionId });
    for (const [ws, s] of subs) {
      if (s.sessionId !== e.sessionId || ws.readyState !== ws.OPEN) continue;
      const deliver =
        e.audience === 'all' ||
        (e.audience === 'teacher' && s.role === 'teacher') ||
        (e.audience === 'participants' && s.role !== 'teacher') ||
        (e.audience === 'participant' && s.participantId === e.participantId);
      if (!deliver) continue;
      ws.send(payload);
      if (e.kind === 'kicked' && s.participantId === e.participantId) ws.close(4004, 'removed');
    }
  });

  // Nhịp tim: đóng kết nối "chết" (điện thoại tắt màn hình, mất Wi-Fi).
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.has(ws)) {
        ws.terminate();
        continue;
      }
      alive.delete(ws);
      ws.ping();
    }
  }, 30_000);
  heartbeat.unref();

  return {
    wss,
    close() {
      off();
      clearInterval(heartbeat);
      for (const ws of wss.clients) ws.close(1001, 'server shutdown');
      wss.close();
      logger.info('live_hub_closed');
    },
  };
}

function decodeExp(jwt: string): number | null {
  try {
    const payload = JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString('utf8')) as { exp?: number };
    return typeof payload.exp === 'number' ? payload.exp : null;
  } catch {
    return null;
  }
}
