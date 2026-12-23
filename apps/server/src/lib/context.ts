import type { Db } from '@edu/database';
import type { LeaseSigner } from '@edu/license';
import type { AppConfig } from '../config.js';
import type { TokenService } from './tokens.js';
import type { SecretBox } from './secret-box.js';
import type { LiveBus } from '../live/bus.js';
import type { PairingStore } from './pairing.js';

export interface AppContext {
  config: AppConfig;
  db: Db;
  tokens: TokenService;
  signer: LeaseSigner;
  startedAt: Date;
  /** null nếu chưa cấu hình AI_KEYS_ENCRYPTION_KEY. */
  secretBox: SecretBox | null;
  /** Cho phép thay fetch khi kiểm thử. */
  aiFetch?: typeof fetch;
  /** Kênh sự kiện lớp học trực tiếp (dùng chung giữa REST và WebSocket). */
  live: LiveBus;
  /** Địa chỉ cho học sinh tính lúc chạy (chế độ máy này: http://<IP Wi-Fi của laptop>:<cổng>, có thể đổi khi đổi mạng). */
  publicBaseUrl?: () => string | undefined;
  /** Chế độ máy này: mã ghép nối PowerPoint Add-in → đăng nhập tài khoản giáo viên của máy. */
  pairing?: { store: PairingStore; teacherEmail: string };
}
