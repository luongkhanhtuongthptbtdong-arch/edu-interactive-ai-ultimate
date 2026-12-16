import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { activateSchema, leaseRefreshSchema } from '@edu/shared';
import { ah, parse } from '../lib/errors.js';
import type { AppContext } from '../lib/context.js';
import { requireAuth } from '../middleware/auth.js';
import type { LicenseService } from '../services/license-service.js';

export function licensesRouter(ctx: AppContext, service: LicenseService) {
  const r = Router();
  r.use(requireAuth(ctx));
  const activateLimiter = rateLimit({
    windowMs: 60 * 60_000,
    limit: ctx.config.NODE_ENV === 'test' ? 1000 : 20,
    keyGenerator: (req) => req.user?.id ?? 'anon',
    message: { error: { code: 'rate_limited', message: 'Thử kích hoạt quá nhiều lần. Vui lòng thử lại sau.' } },
  });

  r.get('/public-key', (_req, res) => {
    res.json({ keyId: ctx.signer.keyId, publicKeyPem: ctx.signer.publicKeyPem() });
  });
  r.get(
    '/mine',
    ah(async (req, res) => res.json({ licenses: await service.listForUser(req.user!.id) })),
  );
  r.post(
    '/activate',
    activateLimiter,
    ah(async (req, res) => {
      const input = parse(activateSchema, req.body);
      res.json(await service.activate(req.user!.id, input.licenseKey, input.device));
    }),
  );
  r.post(
    '/lease',
    ah(async (req, res) => {
      const input = parse(leaseRefreshSchema, req.body);
      res.json(await service.refreshLease(req.user!.id, input.device));
    }),
  );
  return r;
}
