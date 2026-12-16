import type { Db } from '@edu/database';
import type { LeaseSigner } from '@edu/license';
import type { AppConfig } from '../config.js';
import type { TokenService } from './tokens.js';
import type { SecretBox } from './secret-box.js';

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
}
