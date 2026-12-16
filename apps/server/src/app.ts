import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { errorHandler, notFound } from './lib/errors.js';
import type { AppContext } from './lib/context.js';
import { authRouter } from './routes/auth.js';
import { licensesRouter } from './routes/licenses.js';
import { adminRouter } from './routes/admin.js';
import { publicRouter } from './routes/public.js';
import { LicenseService } from './services/license-service.js';
import { AiService } from './services/ai-service.js';
import { aiAdminRouter, aiRouter } from './routes/ai.js';

export function createApp(ctx: AppContext) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', ctx.config.TRUST_PROXY === 'true' ? true : ctx.config.TRUST_PROXY === 'false' ? false : ctx.config.TRUST_PROXY);
  app.use(helmet());
  app.use(
    cors({
      // Ứng dụng Electron gửi Origin "null"/file:// hoặc không có Origin; trình duyệt chỉ được phép từ danh sách cấu hình.
      origin: (origin, cb) => cb(null, !origin || origin === 'null' || ctx.config.corsOrigins.includes(origin)),
      credentials: false,
    }),
  );
  const json = express.json({ limit: '1mb' });
  // /api/ai/image-problem tự phân tích thân (tối đa 12 MB) sau bước xác thực, tránh nhận ảnh lớn từ người chưa đăng nhập.
  app.use((req, res, next) => (req.path === '/api/ai/image-problem' ? next() : json(req, res, next)));
  app.use(
    '/api',
    rateLimit({
      windowMs: 60_000,
      limit: ctx.config.NODE_ENV === 'test' ? 10_000 : 300,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: { error: { code: 'rate_limited', message: 'Quá nhiều yêu cầu. Vui lòng thử lại sau.' } },
    }),
  );
  const licenses = new LicenseService(ctx.db, ctx.signer, ctx.config.LICENSE_OFFLINE_GRACE_DAYS);
  app.use('/api', publicRouter(ctx));
  app.use('/api/auth', authRouter(ctx));
  app.use('/api/licenses', licensesRouter(ctx, licenses));
  const ai = new AiService(ctx);
  app.use('/api/ai', aiRouter(ctx, ai));
  app.use('/api/admin/ai', aiAdminRouter(ctx, ai));
  app.use('/api/admin', adminRouter(ctx, licenses));
  app.use((_req, _res, next) => next(notFound('Đường dẫn API không tồn tại.')));
  app.use(errorHandler);
  return app;
}
