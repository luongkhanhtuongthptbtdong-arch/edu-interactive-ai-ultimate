import express, { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { deckGenInputSchema, imageProblemInputSchema, lessonPlanInputSchema, questionGenInputSchema, type ProviderId } from '@edu/ai-engine';
import { withTransaction } from '@edu/database';
import { ah, badRequest, parse } from '../lib/errors.js';
import { audit } from '../lib/audit.js';
import type { AppContext } from '../lib/context.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { requireActiveLicense } from '../middleware/license.js';
import { AiService, toHttp } from '../services/ai-service.js';

const providerSchema = z.enum(['openai', 'gemini']);
const modelName = z.string().trim().min(1).max(100).regex(/^[\w.\-/:]+$/, 'Tên mô hình không hợp lệ');
const settingsSchema = z
  .object({
    enabled: z.boolean(),
    primaryProvider: providerSchema,
    fallbackProvider: providerSchema.nullable(),
    openaiModel: modelName,
    geminiModel: modelName,
    temperature: z.number().min(0).max(2),
    maxOutputTokens: z.number().int().min(256).max(65536),
    dailyRequestsPerUser: z.number().int().min(0).max(10000),
    monthlyBudgetUsd: z.number().min(0).max(1_000_000),
    prices: z.record(modelName, z.object({ input: z.number().min(0).max(1000), output: z.number().min(0).max(1000) })).default({}),
  })
  .refine((s) => s.fallbackProvider !== s.primaryProvider, { message: 'Nhà cung cấp dự phòng phải khác nhà cung cấp chính', path: ['fallbackProvider'] });

const settingsToJson = (s: Awaited<ReturnType<AiService['settings']>>) => ({
  enabled: s.enabled,
  primaryProvider: s.primary_provider,
  fallbackProvider: s.fallback_provider,
  openaiModel: s.openai_model,
  geminiModel: s.gemini_model,
  temperature: Number(s.temperature),
  maxOutputTokens: s.max_output_tokens,
  dailyRequestsPerUser: s.daily_requests_per_user,
  monthlyBudgetUsd: Number(s.monthly_budget_usd),
  prices: s.prices,
  updatedAt: s.updated_at.toISOString(),
});

/** API AI cho giáo viên. */
export function aiRouter(ctx: AppContext, ai: AiService) {
  const r = Router();
  r.use(requireAuth(ctx));
  const limiter = rateLimit({
    windowMs: 60_000,
    limit: ctx.config.NODE_ENV === 'test' ? 1000 : 10,
    keyGenerator: (req) => req.user!.id,
    message: { error: { code: 'rate_limited', message: 'Gửi yêu cầu AI quá nhanh. Vui lòng đợi một chút.' } },
  });
  // Ảnh lớn: chỉ phân tích thân yêu cầu sau khi đã xác thực + kiểm tra bản quyền (app.ts bỏ qua parser 1 MB cho đường dẫn này).
  r.post(
    '/image-problem',
    requireActiveLicense(ctx),
    limiter,
    express.json({ limit: '12mb' }),
    ah(async (req, res) => res.json(await ai.imageProblem(req.user!.id, parse(imageProblemInputSchema, req.body)))),
  );
  r.get('/status', ah(async (_req, res) => res.json(await ai.publicStatus())));
  r.post(
    '/lesson-plan',
    requireActiveLicense(ctx),
    limiter,
    ah(async (req, res) => res.json(await ai.lessonPlan(req.user!.id, parse(lessonPlanInputSchema, req.body)))),
  );
  r.post(
    '/deck',
    requireActiveLicense(ctx),
    limiter,
    ah(async (req, res) => res.json(await ai.deck(req.user!.id, parse(deckGenInputSchema, req.body)))),
  );
  r.post(
    '/questions',
    requireActiveLicense(ctx),
    limiter,
    ah(async (req, res) => res.json(await ai.questions(req.user!.id, parse(questionGenInputSchema, req.body)))),
  );
  return r;
}

/** API cấu hình AI — chỉ Super Admin. Chế độ máy này: chính giáo viên tự nhập API key của mình (trên máy của mình). */
export function aiAdminRouter(ctx: AppContext, ai: AiService) {
  const r = Router();
  r.use(requireAuth(ctx), ctx.config.LOCAL_MODE ? requireRole('super_admin', 'teacher') : requireRole('super_admin'));

  r.get(
    '/settings',
    ah(async (_req, res) => {
      const [s, keys] = await Promise.all([ai.settings(), ai.keyStatus()]);
      res.json({ settings: settingsToJson(s), keys, encryptionConfigured: !!ctx.secretBox });
    }),
  );

  r.put(
    '/settings',
    ah(async (req, res) => {
      const s = parse(settingsSchema, req.body);
      const row = await withTransaction(ctx.db, async (c) => {
        const u = await c.query(
          `UPDATE ai_settings SET enabled=$1, primary_provider=$2, fallback_provider=$3, openai_model=$4, gemini_model=$5, temperature=$6,
             max_output_tokens=$7, daily_requests_per_user=$8, monthly_budget_usd=$9, prices=$10, updated_by=$11, updated_at=now() WHERE id = 1 RETURNING *`,
          [s.enabled, s.primaryProvider, s.fallbackProvider, s.openaiModel, s.geminiModel, s.temperature, s.maxOutputTokens, s.dailyRequestsPerUser, s.monthlyBudgetUsd, JSON.stringify(s.prices), req.user!.id],
        );
        await audit(c, { actorId: req.user!.id, ip: req.ip, action: 'ai.settings.update', targetType: 'ai_settings', targetId: '1', detail: s });
        return u.rows[0];
      });
      res.json({ settings: settingsToJson(row) });
    }),
  );

  r.put(
    '/keys/:provider',
    ah(async (req, res) => {
      const provider = parse(providerSchema, req.params.provider) as ProviderId;
      const { apiKey } = parse(z.object({ apiKey: z.string().trim().min(10).max(300).regex(/^\S+$/, 'API key không được chứa khoảng trắng') }), req.body);
      const hint = await ai.saveKey(provider, apiKey, req.user!.id);
      // Không ghi API key vào nhật ký, chỉ 4 ký tự cuối.
      await audit(ctx.db, { actorId: req.user!.id, ip: req.ip, action: 'ai.key.set', targetType: 'ai_provider', targetId: provider, detail: { hint } });
      // Nhà cung cấp chính chưa có key (vd. giáo viên chỉ có key Gemini): dùng luôn nhà cung cấp vừa lưu làm chính.
      const keys = await ai.keyStatus();
      const s = await ai.settings();
      if (s.primary_provider !== provider && !keys[s.primary_provider].configured) {
        await ctx.db.query('UPDATE ai_settings SET primary_provider = $1, fallback_provider = NULL, updated_by = $2, updated_at = now() WHERE id = 1', [provider, req.user!.id]);
        await audit(ctx.db, { actorId: req.user!.id, ip: req.ip, action: 'ai.settings.update', targetType: 'ai_settings', targetId: '1', detail: { primaryProvider: provider, reason: 'only_key' } });
      }
      // Kiểm tra mô hình đang chọn còn trong danh sách của key; nếu không, tự chọn mô hình phù hợp (không chặn việc lưu key nếu lỗi mạng).
      let model: string | null = null;
      let modelError: string | null = null;
      try {
        model = await ai.autoSelectModel(provider, req.user!.id, 'key_saved');
      } catch (e) {
        modelError = (toHttp(e, !!ctx.config.LOCAL_MODE) as { message: string }).message;
      }
      res.json({ ok: true, hint, model, modelError });
    }),
  );

  r.delete(
    '/keys/:provider',
    ah(async (req, res) => {
      const provider = parse(providerSchema, req.params.provider);
      await ctx.db.query('DELETE FROM ai_provider_keys WHERE provider = $1', [provider]);
      await audit(ctx.db, { actorId: req.user!.id, ip: req.ip, action: 'ai.key.delete', targetType: 'ai_provider', targetId: provider });
      res.status(204).end();
    }),
  );

  /** Kiểm tra kết nối: dùng key đã lưu, hoặc key mới gửi kèm (chưa lưu). */
  r.post(
    '/test/:provider',
    ah(async (req, res) => {
      const provider = parse(providerSchema, req.params.provider) as ProviderId;
      const body = parse(z.object({ apiKey: z.string().trim().min(10).max(300).optional() }), req.body ?? {});
      const p = await ai.provider(provider, body.apiKey);
      if (!p) throw badRequest('ai_not_configured', 'Chưa có API key cho nhà cung cấp này.');
      const t0 = Date.now();
      try {
        const models = await p.listModels();
        res.json({ ok: true, latencyMs: Date.now() - t0, models: models.slice(0, 200) });
      } catch (e) {
        const he = toHttp(e) as { code?: string; message: string };
        res.json({ ok: false, latencyMs: Date.now() - t0, code: he.code, message: he.message });
      }
    }),
  );

  /** Tự chọn mô hình còn hoạt động trong danh sách mô hình của key đã lưu. */
  r.post(
    '/auto-model/:provider',
    ah(async (req, res) => {
      const provider = parse(providerSchema, req.params.provider) as ProviderId;
      try {
        const model = await ai.autoSelectModel(provider, req.user!.id, 'model_not_found');
        if (!model) throw badRequest('ai_no_model', 'Không tìm thấy mô hình phù hợp trong danh sách của API key này (hoặc chưa lưu key).');
        res.json({ model });
      } catch (e) {
        throw toHttp(e, !!ctx.config.LOCAL_MODE);
      }
    }),
  );

  r.get(
    '/usage',
    ah(async (req, res) => {
      const q = parse(z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }), req.query);
      const [byDay, byUser, byModel, month, recent] = await Promise.all([
        ctx.db.query(
          `SELECT date_trunc('day', created_at)::date AS day, count(DISTINCT request_id)::int AS requests, sum(input_tokens)::int AS input_tokens,
             sum(output_tokens)::int AS output_tokens, sum(cost_usd)::float AS cost_usd, count(*) FILTER (WHERE NOT success)::int AS errors
           FROM ai_usage WHERE created_at > now() - make_interval(days => $1) GROUP BY 1 ORDER BY 1 DESC`,
          [q.days],
        ),
        ctx.db.query(
          `SELECT u.email, count(DISTINCT a.request_id)::int AS requests, sum(a.cost_usd)::float AS cost_usd FROM ai_usage a LEFT JOIN users u ON u.id = a.user_id
           WHERE a.created_at > now() - make_interval(days => $1) GROUP BY u.email ORDER BY requests DESC LIMIT 50`,
          [q.days],
        ),
        ctx.db.query(
          `SELECT provider, model, count(*)::int AS calls, sum(input_tokens)::int AS input_tokens, sum(output_tokens)::int AS output_tokens, sum(cost_usd)::float AS cost_usd
           FROM ai_usage WHERE created_at > now() - make_interval(days => $1) GROUP BY provider, model ORDER BY calls DESC`,
          [q.days],
        ),
        ctx.db.query<{ cost: number | null }>("SELECT sum(cost_usd)::float AS cost FROM ai_usage WHERE created_at >= date_trunc('month', now())"),
        ctx.db.query(
          `SELECT a.created_at, u.email, a.feature, a.provider, a.model, a.input_tokens, a.output_tokens, a.cost_usd::float, a.success, a.error_code, a.latency_ms
           FROM ai_usage a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.created_at DESC LIMIT 100`,
        ),
      ]);
      res.json({ byDay: byDay.rows, byUser: byUser.rows, byModel: byModel.rows, monthCostUsd: month.rows[0]?.cost ?? 0, recent: recent.rows });
    }),
  );
  return r;
}
