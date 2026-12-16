import type { Db } from '@edu/database';
import type { LeaseSigner } from '@edu/license';
import type { AppConfig } from '../config.js';
import type { TokenService } from './tokens.js';

export interface AppContext {
  config: AppConfig;
  db: Db;
  tokens: TokenService;
  signer: LeaseSigner;
  startedAt: Date;
}
