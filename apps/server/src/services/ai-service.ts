import { randomUUID } from 'node:crypto';
import {
  AiError, AiGateway, GeminiProvider, OpenAiProvider, LESSON_PLAN_SYSTEM, QUESTION_SYSTEM, VERIFY_SYSTEM,
  checkQuestions, compareVerification, pickModel, lessonPlanPrompt, lessonPlanSchema, parseWithSchema, questionListSchema, questionPrompt,
  verifyPrompt, verifyResultSchema, type AiProvider, type GenerateResult, type LessonPlanInput, type ProviderId, type QuestionGenInput,
  type QuestionIssue, IMAGE_PROBLEM_SYSTEM, checkImageProblem, imageProblemPrompt, imageProblemSchema, type AiImage,
  type ImageProblemInput, DECK_SYSTEM, aiDeckSchema, checkDeck, deckPrompt, deckQuestions, type DeckGenInput, type DeckIssue,
} from '@edu/ai-engine';
import type { AppContext } from '../lib/context.js';
import { HttpError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import { audit } from '../lib/audit.js';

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
/** Chế độ "trên máy này": chính giáo viên giữ API key, nên hướng dẫn nói thẳng việc cần làm. */
const AI_ERROR_HINT_LOCAL: Record<string, string> = {
  not_configured: 'Chưa có API key AI. Vào mục Cài đặt AI, dán API key Gemini hoặc OpenAI rồi bấm "Lưu key".',
  auth_failed: 'API key AI không đúng hoặc đã bị thu hồi. Vào Cài đặt AI, tạo key mới tại Google AI Studio / OpenAI rồi lưu lại.',
  quota_exceeded:
    'API key đã hết lượt dùng (key Gemini miễn phí bị giới hạn số lượt mỗi ngày; key OpenAI cần nạp tín dụng). Thử lại sau, hoặc thêm key của nhà cung cấp còn lại làm dự phòng trong Cài đặt AI.',
  rate_limited: 'Nhà cung cấp AI báo gửi quá nhiều yêu cầu trong thời gian ngắn. Đợi khoảng 1 phút rồi bấm lại.',
  model_not_found: 'Mô hình AI đang chọn không còn được nhà cung cấp hỗ trợ. Vào Cài đặt AI, bấm "Kiểm tra key đã lưu" rồi "Tự chọn mô hình".',
  timeout: 'AI phản hồi quá lâu. Kiểm tra Internet rồi thử lại; có thể giảm số tiết hoặc bớt tài liệu nguồn.',
  network: 'Không kết nối được tới nhà cung cấp AI. Kiểm tra Internet của laptop (Wi-Fi lớp học không có Internet thì AI không chạy được).',
  invalid_output: 'AI trả kết quả không đầy đủ. Bấm lại để thử lần nữa; nếu vẫn lỗi, giảm số tiết hoặc bớt yêu cầu.',
};

export const toHttp = (e: unknown, local = false) => {
  if (e instanceof AiError) {
    const hint = (local ? AI_ERROR_HINT_LOCAL[e.code] : undefined) ?? AI_ERROR_HINT[e.code];
    // Giữ thông điệp gốc của nhà cung cấp (đã không chứa key) để giáo viên/kỹ thuật biết chính xác lỗi gì.
    return new HttpError(AI_ERROR_STATUS[e.code] ?? 502, `ai_${e.code}`, hint ? (local ? `${hint} (Chi tiết: ${e.message})` : hint) : e.message);
  }
  return e;
};

/** Số token đầu ra tối thiểu theo chức năng: giáo án / bài trình chiếu là JSON dài (mô hình suy luận còn tính cả token suy nghĩ). */
const MIN_OUTPUT_TOKENS: Record<string, number> = { lesson_plan: 16000, deck: 16000, questions: 8000 };
/** Trần an toàn chung cho các mô hình phổ biến hiện nay (gpt-4.1-mini: 32 768; Gemini flash: 65 536). */
const MAX_OUTPUT_TOKENS = 32768;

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

  /**
   * Nhà cung cấp thực dùng: nhà cung cấp chính nếu có key, nếu không thì nhà cung cấp còn lại có key
   * (giáo viên chỉ nhập key Gemini nhưng cấu hình còn để OpenAI là chính vẫn dùng được AI).
   */
  private route(s: AiSettingsRow, keys: Record<ProviderId, { configured: boolean }>): { primary: ProviderId | null; fallback: ProviderId | null } {
    const other: ProviderId = s.primary_provider === 'openai' ? 'gemini' : 'openai';
    const primary = keys[s.primary_provider].configured ? s.primary_provider : keys[other].configured ? other : null;
    const fallback = s.fallback_provider && s.fallback_provider !== primary && keys[s.fallback_provider].configured ? s.fallback_provider : null;
    return { primary, fallback };
  }

  /** Trạng thái hiển thị cho giáo viên (không lộ key). */
  async publicStatus() {
    const [s, keys] = await Promise.all([this.settings(), this.keyStatus()]);
    const { primary, fallback } = this.route(s, keys);
    const ready = s.enabled && !!primary && !!this.ctx.secretBox;
    const local = !!this.ctx.config.LOCAL_MODE;
    return {
      ready,
      enabled: s.enabled,
      primaryProvider: primary ?? s.primary_provider,
      fallbackProvider: fallback,
      message: ready
        ? null
        : !s.enabled
          ? local ? 'Chức năng AI đang tắt. Bật lại trong mục Cài đặt AI.' : 'Chủ sở hữu đã tạm tắt chức năng AI.'
          : local
            ? 'Chức năng AI chưa sẵn sàng: vào mục Cài đặt AI, dán API key Google Gemini (lấy tại aistudio.google.com/apikey) hoặc OpenAI rồi bấm "Lưu key".'
            : 'Chức năng AI chưa sẵn sàng: chủ sở hữu phần mềm cần cấu hình API key (OpenAI hoặc Gemini) trong mục Cài đặt AI.',
    };
  }

  /**
   * Mô hình đang chọn không còn (404) hoặc chưa kiểm tra: liệt kê mô hình bằng chính key đã lưu, chọn mô hình
   * phù hợp nhất, lưu vào cấu hình và ghi nhật ký. Trả tên mô hình mới, hoặc null nếu không tìm được.
   */
  async autoSelectModel(provider: ProviderId, actorId: string | null, reason: string): Promise<string | null> {
    const p = await this.provider(provider);
    if (!p) return null;
    const s = await this.settings();
    const current = provider === 'openai' ? s.openai_model : s.gemini_model;
    const models = await p.listModels();
    const pick = pickModel(provider, models, reason === 'model_not_found' ? undefined : current);
    if (!pick || pick === current) return pick;
    await this.ctx.db.query(`UPDATE ai_settings SET ${provider === 'openai' ? 'openai_model' : 'gemini_model'} = $1, updated_at = now() WHERE id = 1`, [pick]);
    await audit(this.ctx.db, { actorId, action: 'ai.model.auto', targetType: 'ai_settings', targetId: '1', detail: { provider, from: current, to: pick, reason } }).catch(
      (e: unknown) => logger.warn('ai_model_audit_failed', { err: String((e as Error).message) }),
    );
    logger.info('ai_model_auto_selected', { provider, from: current, to: pick, reason });
    return pick;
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
    let s = await this.settings();
    if (!s.enabled) throw new HttpError(503, 'ai_disabled', this.ctx.config.LOCAL_MODE ? 'Chức năng AI đang tắt. Bật lại trong mục Cài đặt AI.' : 'Chủ sở hữu đã tạm tắt chức năng AI.');
    const keys = await this.keyStatus();
    const route = this.route(s, keys);
    const primary = route.primary ? await this.provider(route.primary) : null;
    if (!primary) throw new AiError('not_configured', 'not configured');
    const fb = route.fallback ? await this.provider(route.fallback) : null;
    await this.checkQuota(userId, s);
    const baseFeature = feature.split('.')[0]!;
    let maxOutputTokens = Math.min(MAX_OUTPUT_TOKENS, Math.max(s.max_output_tokens, MIN_OUTPUT_TOKENS[baseFeature] ?? 0));
    const call = async () => {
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
        return await gw.generate({ ...req, temperature: req.temperature ?? Number(s.temperature), maxOutputTokens });
      } finally {
        await logs;
      }
    };
    let healed = false;
    let widened = false;
    for (;;) {
      try {
        return await call();
      } catch (e) {
        if (!(e instanceof AiError)) throw e;
        // Mô hình bị nhà cung cấp ngừng (vd. gemini-2.5-flash, 10/2026): tự chọn mô hình còn hoạt động rồi thử lại một lần.
        if (e.code === 'model_not_found' && e.provider && !healed) {
          healed = true;
          const picked = await this.autoSelectModel(e.provider, userId, 'model_not_found').catch(() => null);
          if (picked) {
            s = await this.settings();
            continue;
          }
        }
        // Bị cắt vì hết token đầu ra: thử lại một lần với giới hạn gấp đôi (tối đa trần an toàn).
        if (e.truncated && !widened && maxOutputTokens < MAX_OUTPUT_TOKENS) {
          widened = true;
          maxOutputTokens = Math.min(MAX_OUTPUT_TOKENS, maxOutputTokens * 2);
          continue;
        }
        throw e;
      }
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
      throw toHttp(e, !!this.ctx.config.LOCAL_MODE);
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
      throw toHttp(e, !!this.ctx.config.LOCAL_MODE);
    }
  }

  /** Bài trình chiếu tương tác: slide nội dung + hoạt động; đáp án được kiểm tra tất định và (nếu bật) AI giải độc lập để đối chiếu. */
  async deck(userId: string, input: DeckGenInput) {
    const requestId = randomUUID();
    try {
      const { data, result } = await this.runJson(userId, 'deck', requestId, DECK_SYSTEM, deckPrompt(input), (t) => parseWithSchema(t, aiDeckSchema));
      const issues: DeckIssue[] = checkDeck(data, input.activities);
      let verification: 'done' | 'skipped' | 'failed' = 'skipped';
      const qs = deckQuestions(data);
      if (input.verify && qs.length) {
        try {
          const v = await this.runJson(userId, 'deck.verify', requestId, VERIFY_SYSTEM, verifyPrompt(qs.map((x) => x.q)), (t) => parseWithSchema(t, verifyResultSchema), 0);
          issues.push(...compareVerification(qs.map((x) => x.q), v.data).map((x) => ({ slide: qs[x.index]!.slide, severity: x.severity, message: x.message })));
          verification = 'done';
        } catch (e) {
          if (e instanceof HttpError) throw e;
          verification = 'failed';
          logger.warn('ai_deck_verify_failed', { err: String((e as Error).message) });
        }
      }
      return { requestId, deck: data, issues, verification, meta: meta(result) };
    } catch (e) {
      throw toHttp(e, !!this.ctx.config.LOCAL_MODE);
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
      throw toHttp(e, !!this.ctx.config.LOCAL_MODE);
    }
  }
}

const meta = (r: GenerateResult) => ({ provider: r.provider, model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, latencyMs: r.latencyMs });
