import { Router } from 'express';
import { z } from 'zod';
import { ah, parse } from '../lib/errors.js';
import type { AppContext } from '../lib/context.js';

function cmpSemver(a: string, b: string): number {
  const pa = a.split('-')[0]!.split('.').map(Number);
  const pb = b.split('-')[0]!.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
}

export function publicRouter(ctx: AppContext) {
  const r = Router();
  r.get(
    '/health',
    ah(async (_req, res) => {
      let db = true;
      try {
        await ctx.db.query('SELECT 1');
      } catch {
        db = false;
      }
      res.status(db ? 200 : 503).json({ ok: db, service: 'edu-interactive-server', version: process.env.npm_package_version ?? '0.2.0', db, time: new Date().toISOString() });
    }),
  );
  /** Ứng dụng desktop kiểm tra cập nhật. */
  r.get(
    '/versions/latest',
    ah(async (req, res) => {
      const q = parse(z.object({ channel: z.enum(['stable', 'beta']).default('stable'), current: z.string().max(40).optional() }), req.query);
      const rows = await ctx.db.query<{ version: string; release_notes: string; download_url: string | null; min_supported: boolean; published_at: Date }>(
        'SELECT version, release_notes, download_url, min_supported, published_at FROM app_versions WHERE channel = $1',
        [q.channel],
      );
      const sorted = rows.rows.sort((a, b) => cmpSemver(b.version, a.version));
      const latest = sorted[0] ?? null;
      const minSupported = sorted.find((v) => v.min_supported) ?? null;
      res.json({
        latest,
        updateAvailable: !!(latest && q.current && cmpSemver(latest.version, q.current) > 0),
        updateRequired: !!(minSupported && q.current && cmpSemver(minSupported.version, q.current) > 0),
      });
    }),
  );
  return r;
}
