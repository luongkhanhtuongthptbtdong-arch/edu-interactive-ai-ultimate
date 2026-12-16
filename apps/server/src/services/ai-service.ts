import { randomUUID } from 'node:crypto';
import {
  AiError, AiGateway, GeminiProvider, OpenAiProvider, LESSON_PLAN_SYSTEM, QUESTION_SYSTEM, VERIFY_SYSTEM,
  checkQuestions, compareVerification, lessonPlanPrompt, lessonPlanSchema, parseWithSchema, questionListSchema, questionPrompt,
  verifyPrompt, verifyResultSchema, type AiProvider, type GenerateResult, type LessonPlanInput, type ProviderId, type QuestionGenInput,
  type QuestionIssue, IMAGE_PROBLEM_SYSTEM, checkImageProblem, imageProblemPrompt, imageProblemSchema, type AiImage,
  type ImageProblemInput,
} from '@edu/ai-engine';
import type { AppContext } from '../lib/context.js';
import { HttpError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

export interface AiSettingsRow {
  enabled: boolean;
  primary_provider: ProviderId;
  fallback_provider: ProviderId | null;
  openai_model: string;
  gemini_model: string;
  temperature: string;
  max_output_tokens: number;
  daily_requests_per_user: number;
  monthly_budget_usd: string;
  prices: Record<string, { input: number; output: number }>;
  updated_at: Date;
}

const AI_ERROR_STATUS: Record<string, number> = {
  not_configured: 503, auth_failed: 502, rate_limited: 503, quota_exceeded: 503, bad_request: 502, model_not_found: 502,
  content_blocked: 422, unavailable: 503, timeout: 504, network: 503, invalid_output: 502,
};
const AI_ERROR_HINT: Record<string, string> = {
  not_configured: 'Chủ sở hữu chưa cấu hình API key AI.',
  auth_failed: 'API key AI không hợp lệ — chủ sở hữu cần kiểm tra lại trong Cài đặt AI.',
  quota_exceeded: 'Tài khoản nhà cung cấp AI đã hết hạn mức/tín dụng.',
};

export const toHttp = (e: unknown) => {
  if (e instanceof AiError) return new HttpError(AI_ERROR_STATUS[e.code] ?? 502, `ai_${e.code}`, AI_ERROR_HINT[e.code] ?? e.message);
  return e;
};

export class AiService {
  constructor(private ctx: AppContext) {}

  async settings(): Promise<AiSettingsRow> {
    const r = await this.ctx.db.query<AiSettingsRow>('SELECT * FROM ai_settings WHERE id = 1');
    return r.rows[0]!;
  }

  async keyStatus(): Promise<Record<ProviderId, { configured: boolean; hint: string | null; updatedAt: string | null }>> {
    const r = await this.ctx.db.query<{ provider: ProviderId; key_hint: string; updated_at: Date }>('SELECT provider, key_hint, updated_at FROM ai_provider_keys');
    const out = { openai: { configured: false, hint: null, updatedAt: null }, gemini: { configured: false, hint: null, updatedAt: null } } as Record<
      ProviderId,
      { configured: boolean; hint: string | null; updatedAt: string | null }
    >;
    for (const row of r.rows) out[row.provider] = { configured: true, hint: row.key_hint, updatedAt: row.updated_at.toISOString() };
    return out;
  }

  async saveKey(provider: ProviderId, apiKey: string, actorId: string) {
    if (!this.ctx.secretBox) throw new HttpError(503, 'encryption_not_configured', 'Máy chủ chưa đặt AI_KEYS_ENCRYPTION_KEY nên không thể lưu API key an toàn.');
    const box = this.ctx.secretBox.seal(apiKey, `ai-key:${provider}`);
    const hint = `…${apiKey.slice(-4)}`;
    await this.ctx.db.query(
      `INSERT INTO ai_provider_keys (provider, ciphertext, iv, auth_tag, key_hint, updated_by) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (provider) DO UPDATE SET ciphertext = EXCLUDED.ciphertext, iv = EXCLUDED.iv, auth_tag = EXCLUDED.auth_tag,
         key_hint = EXCLUDED.key_hint, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [provider, box.ciphertext, box.iv, box.authTag, hint, actorId],
    );
    return hint;
  }

  private async loadKey(provider: ProviderId): Promise<string | null> {
    const r = await this.ctx.db.query<{ ciphertext: Buffer; iv: Buffer; auth_tag: Buffer }>('SELECT ciphertext, iv, auth_tag FROM ai_provider_keys WHERE provider = $1', [provider]);
    const row = r.rows[0];
    if (!row || !this.ctx.secretBox) return null;
    try {
      return this.ctx.secretBox.open({ ciphertext: row.ciphertext, iv: row.iv, authTag: row.auth_tag }, `ai-key:${provider}`);
    } catch {
      logger.error('ai_key_decrypt_failed', { provider });
      return null;
    }
  }

  async provider(id: ProviderId, apiKeyOverride?: string): Promise<AiProvider | null> {
    const apiKey = apiKeyOverride ?? (await this.loadKey(id));
    if (!apiKey) return null;
    const common = { apiKey, timeoutMs: this.ctx.config.AI_REQUEST_TIMEOUT_MS, fetchImpl: this.ctx.aiFetch };
    return id === 'openai'
      ? new OpenAiProvider({ ...common, baseUrl: this.ctx.config.OPENAI_BASE_URL })
      : new GeminiProvider({ ...common, baseUrl: this.ctx.config.GEMINI_BASE_URL });
  }

  /** Trạng thái hiển thị cho giáo viên (không lộ key). */
  async publicStatus() {
    const [s, keys] = await Promise.all([this.settings(), this.keyStatus()]);
    const ready = s.enabled && keys[s.primary_provider].configured && !!this.ctx.secretBox;
    return {
      ready,
      enabled: s.enabled,
      primaryProvider: s.primary_provider,
      fallbackProvider: s.fallback_provider && keys[s.fallback_provider].configured ? s.fallback_provider : null,
      message: ready
        ? null
        : !s.enabled
          ? 'Chủ sở hữu đã tạm tắt chức năng AI.'
          : 'Chức năng AI chưa sẵn sàng: chủ sở hữu phần mềm cần cấu hình API key (OpenAI hoặc Gemini) trong mục Cài đặt AI.',
    };
  }

  private cost(s: AiSettingsRow, model: string, inTok: number, outTok: number) {
    const p = s.prices[model];
    if (!p) return 0;
    return (inTok * p.input + outTok * p.output) / 1_000_000;
  }

  private async checkQuota(userId: string, s: AiSettingsRow) {
    if (s.daily_requests_per_user > 0) {
      const r = await this.ctx.db.query<{ n: string }>(
        "SELECT count(DISTINCT request_id) n FROM ai_usage WHERE user_id = $1 AND created_at >= date_trunc('day', now())",
        [userId],
      );
      if (Number(r.rows[0]!.n) >= s.daily_requests_per_user)
        throw new HttpError(429, 'ai_daily_limit', `Bạn đã dùng hết ${s.daily_requests_per_user} lượt AI hôm nay. Vui lòng thử lại vào ngày mai.`);
    }
    if (Number(s.monthly_budget_usd) > 0) {
      const r = await this.ctx.db.query<{ total: string | null }>("SELECT sum(cost_usd) total FROM ai_usage WHERE created_at >= date_trunc('month', now())");
      if (Number(r.rows[0]!.total ?? 0) >= Number(s.monthly_budget_usd))
        throw new HttpError(429, 'ai_budget_exceeded', 'Đã đạt giới hạn chi phí AI của tháng. Liên hệ chủ sở hữu phần mềm.');
    }
  }

  /** Gọi AI có kiểm hạn mức, thử lại/chuyển nhà cung cấp và ghi nhật ký từng lần gọi. */
  private async run(userId: string, feature: string, requestId: string, req: { system: string; prompt: string; json: boolean; temperature?: number; images?: AiImage[] }) {
    const s = await this.settings();
    if (!s.enabled) throw new HttpError(503, 'ai_disabled', 'Chủ sở hữu đã tạm tắt chức năng AI.');
    const primary = await this.provider(s.primary_provider);
    if (!primary) throw new AiError('not_configured', 'not configured');
    const fb = s.fallback_provider ? await this.provider(s.fallback_provider) : null;
    await this.checkQuota(userId, s);
    const modelOf = (p: ProviderId) => (p === 'openai' ? s.openai_model : s.gemini_model);
    // Ghi nhật ký tuần tự để id tăng đúng thứ tự các lần thử (chính → dự phòng); lỗi ghi không chặn kết quả AI.
    let logs: Promise<unknown> = Promise.resolve();
    const gw = new AiGateway({
      primary: { provider: primary, model: modelOf(primary.id) },
      fallback: fb ? { provider: fb, model: modelOf(fb.id) } : null,
      onAttempt: ({ provider, model, error, result }) => {
        logs = logs.then(() =>
          this.ctx.db.query(
            `INSERT INTO ai_usage (request_id, user_id, feature, provider, model, input_tokens, output_tokens, cost_usd, success, error_code, latency_ms)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
            [
              requestId, userId, feature, provider, result?.model ?? model, result?.inputTokens ?? 0, result?.outputTokens ?? 0,
              result ? this.cost(s, model, result.inputTokens, result.outputTokens) : 0, !!result, error?.code ?? null, result?.latencyMs ?? null,
            ],
          ).catch((e: unknown) => console.error('[ai_usage] ghi nhật ký thất bại:', (e as Error).message)),
        );
      },
    });
    try {
      return await gw.generate({ ...req, temperature: req.temperature ?? Number(s.temperature), maxOutputTokens: s.max_output_tokens });
    } finally {
      await logs;
    }
  }

  /** Sinh JSON theo schema; nếu sai cấu trúc thì yêu cầu mô hình sửa một lần. */
  private async runJson<T>(
    userId: string,
    feature: string,
    requestId: string,
    system: string,
    prompt: string,
    parse: (t: string) => T,
    temperature?: number,
    images?: AiImage[],
  ) {
    const first = await this.run(userId, feature, requestId, { system, prompt, json: true, temperature, images });
    try {
      return { data: parse(first.text), result: first };
    } catch (e) {
      if (!(e instanceof AiError)) throw e;
      const repair = await this.run(userId, `${feature}.repair`, requestId, {
        system,
        json: true,
        prompt: `${prompt}\n\nLần trả lời trước KHÔNG hợp lệ (${e.message}). Hãy trả lại đầy đủ, đúng cấu trúc JSON yêu cầu.`,
        images,
      });
      return { data: parse(repair.text), result: repair };
    }
  }

  async lessonPlan(userId: string, input: LessonPlanInput) {
    const requestId = randomUUID();
    try {
      const { data, result } = await this.runJson(userId, 'lesson_plan', requestId, LESSON_PLAN_SYSTEM, lessonPlanPrompt(input), (t) => parseWithSchema(t, lessonPlanSchema));
      return { requestId, plan: data, meta: meta(result) };
    } catch (e) {
      throw toHttp(e);
    }
  }

  async questions(userId: string, input: QuestionGenInput) {
    const requestId = randomUUID();
    try {
      const { data, result } = await this.runJson(userId, 'questions', requestId, QUESTION_SYSTEM, questionPrompt(input), (t) => parseWithSchema(t, questionListSchema));
      const issues: QuestionIssue[] = checkQuestions(data.questions);
      let verification: 'done' | 'skipped' | 'failed' = 'skipped';
      if (input.verify) {
        try {
          const v = await this.runJson(userId, 'questions.verify', requestId, VERIFY_SYSTEM, verifyPrompt(data.questions), (t) => parseWithSchema(t, verifyResultSchema), 0);
          issues.push(...compareVerification(data.questions, v.data));
          verification = 'done';
        } catch (e) {
          if (e instanceof HttpError) throw e;
          verification = 'failed';
          logger.warn('ai_verify_failed', { err: String((e as Error).message) });
        }
      }
      return { requestId, questions: data.questions, issues, verification, meta: meta(result) };
    } catch (e) {
      throw toHttp(e);
    }
  }

  /** Ảnh → bài toán (AI thị giác). Ảnh không được lưu trên máy chủ; chỉ ghi nhật ký token/chi phí. */
  async imageProblem(userId: string, input: ImageProblemInput) {
    const requestId = randomUUID();
    try {
      const { data, result } = await this.runJson(
        userId,
        'image_problem',
        requestId,
        IMAGE_PROBLEM_SYSTEM,
        imageProblemPrompt(input),
        (t) => parseWithSchema(t, imageProblemSchema),
        0.1,
        [input.image],
      );
      if (input.task === 'transcribe') data.solution = null;
      return { requestId, result: data, issues: checkImageProblem(data, input.ocrText), meta: meta(result) };
    } catch (e) {
      throw toHttp(e);
    }
  }
}

const meta = (r: GenerateResult) => ({ provider: r.provider, model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, latencyMs: r.latencyMs });
