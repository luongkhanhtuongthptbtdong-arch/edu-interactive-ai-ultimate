import { afterAll, describe, expect, it } from 'vitest';
import { WebSocketServer } from 'ws';
import type { AddressInfo } from 'node:net';
import { LiveSocket, wsUrlFor } from '../electron/live-socket';

describe('LiveSocket (kết nối thời gian thực của giáo viên)', () => {
  const wss = new WebSocketServer({ port: 0, path: '/ws/live' });
  const port = () => (wss.address() as AddressInfo).port;
  const auths: { accessToken: string; sessionId: string }[] = [];
  wss.on('connection', (ws) => {
    ws.once('message', (m) => {
      const msg = JSON.parse(String(m));
      auths.push(msg);
      ws.send(JSON.stringify({ type: 'ready' }));
      if (auths.length === 1) {
        ws.send(JSON.stringify({ type: 'event', kind: 'responses', sessionId: msg.sessionId }));
        ws.send(JSON.stringify({ type: 'event', kind: 'state', sessionId: 'other-session' }));
        setTimeout(() => ws.close(4001, 'token expired'), 50);
      }
    });
  });
  afterAll(() => new Promise((r) => wss.close(r)));

  it('đổi URL http(s) sang ws(s)', () => {
    expect(wsUrlFor('http://192.168.1.10:8787')).toBe('ws://192.168.1.10:8787/ws/live');
    expect(wsUrlFor('https://edu.example.vn')).toBe('wss://edu.example.vn/ws/live');
  });

  it('xác thực, chuyển sự kiện của đúng phiên, tự kết nối lại với token mới khi token hết hạn', async () => {
    let n = 0;
    const events: string[] = [];
    const statuses: string[] = [];
    const sock = new LiveSocket({
      serverUrl: () => `http://127.0.0.1:${port()}`,
      token: async () => `token-${++n}`,
      onEvent: (e) => events.push(e.kind),
      onStatus: (s) => statuses.push(s.status),
    });
    sock.watch('sess-1');
    const until = Date.now() + 8000;
    while (auths.length < 2 && Date.now() < until) await new Promise((r) => setTimeout(r, 50));
    sock.stop();
    expect(auths.map((a) => a.accessToken)).toEqual(['token-1', 'token-2']);
    expect(auths.every((a) => a.sessionId === 'sess-1')).toBe(true);
    expect(events.slice(0, 2)).toEqual(['resync', 'responses']);
    expect(events).not.toContain('state');
    expect(statuses).toContain('offline');
    expect(statuses.at(-1)).toBe('closed');
  });
});
