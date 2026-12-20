import { EventEmitter } from 'node:events';

/**
 * Kênh sự kiện trong tiến trình cho lớp học trực tiếp.
 * Máy chủ chỉ đẩy thông báo "có thay đổi" qua WebSocket; client tải lại dữ liệu qua REST (đã xác thực, đã lọc đáp án).
 * Giới hạn: chỉ hoạt động khi chạy MỘT tiến trình máy chủ (không chia sẻ giữa nhiều instance).
 */
export type LiveEventKind = 'state' | 'participants' | 'responses' | 'ended' | 'kicked';
export interface LiveEvent {
  sessionId: string;
  kind: LiveEventKind;
  /** 'all' = giáo viên + học sinh; 'teacher' = chỉ giáo viên; 'participant' = một học sinh. */
  audience: 'all' | 'teacher' | 'participant' | 'participants';
  participantId?: string;
}

export class LiveBus {
  private readonly ee = new EventEmitter();
  /** participantId -> số kết nối WebSocket đang mở. */
  private readonly presence = new Map<string, number>();
  constructor() {
    this.ee.setMaxListeners(0);
  }
  emit(e: LiveEvent) {
    this.ee.emit('event', e);
  }
  on(fn: (e: LiveEvent) => void) {
    this.ee.on('event', fn);
    return () => this.ee.off('event', fn);
  }
  connected(participantId: string, delta: 1 | -1) {
    const n = (this.presence.get(participantId) ?? 0) + delta;
    if (n <= 0) this.presence.delete(participantId);
    else this.presence.set(participantId, n);
  }
  isOnline(participantId: string) {
    return this.presence.has(participantId);
  }
}
