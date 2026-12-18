import { readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { createPool, migrate } from '@edu/database';
import { LeaseSigner } from '@edu/license';
import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { TokenService } from './lib/tokens.js';
import { logger } from './lib/logger.js';
import { SecretBox } from './lib/secret-box.js';
import { LiveBus } from './live/bus.js';
import { attachLiveHub } from './live/ws-hub.js';
import { startRetentionJob } from './live/retention.js';

async function main() {
  const config = loadConfig();
  const db = createPool(config.DATABASE_URL);
  await migrate(db, undefined, (m) => logger.info(m));
  const signer = new LeaseSigner(config.licensePrivateKeyPem);
  const tokens = new TokenService(config.JWT_SECRET, config.ACCESS_TOKEN_TTL_MIN, config.REFRESH_TOKEN_TTL_DAYS);
  const secretBox = config.AI_KEYS_ENCRYPTION_KEY ? new SecretBox(config.AI_KEYS_ENCRYPTION_KEY) : null;
  if (!secretBox) logger.warn('AI_KEYS_ENCRYPTION_KEY chưa đặt: không thể lưu API key AI (chức năng AI sẽ báo chưa cấu hình).');
  const ctx = { config, db, tokens, signer, startedAt: new Date(), secretBox, live: new LiveBus() };
  const app = createApp(ctx);

  const server =
    config.TLS_CERT_FILE && config.TLS_KEY_FILE
      ? https.createServer({ cert: readFileSync(config.TLS_CERT_FILE), key: readFileSync(config.TLS_KEY_FILE) }, app)
      : http.createServer(app);
  const hub = attachLiveHub(server, ctx);
  const stopRetention = startRetentionJob(ctx);
  server.listen(config.PORT, config.HOST, () => {
    logger.info('server_started', { port: config.PORT, tls: !!config.TLS_CERT_FILE, signingKeyId: signer.keyId });
    if (!config.PUBLIC_BASE_URL) logger.warn('PUBLIC_BASE_URL chưa đặt: link/QR vào lớp dùng địa chỉ mà ứng dụng giáo viên đang kết nối.');
    if (!config.TLS_CERT_FILE && config.NODE_ENV === 'production') logger.warn('Đang chạy HTTP: hãy đặt máy chủ sau reverse proxy HTTPS (xem docs/DEPLOYMENT.md).');
  });
  const shutdown = () => {
    logger.info('shutting_down');
    stopRetention();
    hub.close();
    server.close(() => db.end().then(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  logger.error('startup_failed', { err: String(err?.message ?? err) });
  console.error(err?.message ?? err);
  process.exit(1);
});
