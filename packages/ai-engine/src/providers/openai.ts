import { AiError, type AiProvider, type GenerateRequest, type GenerateResult } from '../types.js';
import { postJson, type FetchLike } from './http.js';

export interface OpenAiOptions {
  apiKey: string;
  baseUrl?: string; // mặc định https://api.openai.com/v1
  timeoutMs?: number;
  fetchImpl?: FetchLike;
}

interface ChatCompletion {
  model?: string;
  choices?: { message?: { content?: string | null; refusal?: string | null }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

/** Mô hình suy luận (o-series, gpt-5*) không nhận tham số temperature tùy ý. */
const isReasoningModel = (m: string) => /^(o\d|gpt-5)/i.test(m);

export class OpenAiProvider implements AiProvider {
  readonly id = 'openai' as const;
  private base: string;
  private fetchImpl: FetchLike;
  constructor(private opts: OpenAiOptions) {
    this.base = (opts.baseUrl ?? 'https://api.openai.com/v1').replace(/\/$/, '');
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }
  private headers() {
    return { Authorization: `Bearer ${this.opts.apiKey}` };
  }

  async generate(req: GenerateRequest, signal?: AbortSignal): Promise<GenerateResult> {
    const t0 = Date.now();
    const body: Record<string, unknown> = {
      model: req.model,
      messages: [
        { role: 'system', content: req.system },
        {
          role: 'user',
          content: req.images?.length
            ? [
                { type: 'text', text: req.prompt },
                ...req.images.map((im) => ({ type: 'image_url', image_url: { url: `data:${im.mimeType};base64,${im.base64}`, detail: 'high' } })),
              ]
            : req.prompt,
        },
      ],
      max_completion_tokens: req.maxOutputTokens ?? 8000,
    };
    if (req.temperature !== undefined && !isReasoningModel(req.model)) body.temperature = req.temperature;
    if (req.json) body.response_format = { type: 'json_object' };
    const r = (await postJson('openai', this.fetchImpl, `${this.base}/chat/completions`, { headers: this.headers(), body }, this.opts.timeoutMs ?? 180_000, signal)) as ChatCompletion;
    const choice = r?.choices?.[0];
    if (choice?.message?.refusal) throw new AiError('content_blocked', `openai: mô hình từ chối yêu cầu (${choice.message.refusal})`, 'openai');
    const text = choice?.message?.content;
    // Mô hình suy luận có thể dùng hết token cho phần suy luận và trả nội dung rỗng với finish_reason=length.
    if (choice?.finish_reason === 'length') throw new AiError('invalid_output', 'openai: phản hồi bị cắt do vượt giới hạn token đầu ra', 'openai', undefined, undefined, true);
    if (typeof text !== 'string' || !text.trim()) throw new AiError('invalid_output', 'openai: phản hồi rỗng', 'openai');
    return {
      text,
      provider: 'openai',
      model: r.model ?? req.model,
      inputTokens: r.usage?.prompt_tokens ?? 0,
      outputTokens: r.usage?.completion_tokens ?? 0,
      latencyMs: Date.now() - t0,
    };
  }

  async listModels(signal?: AbortSignal): Promise<string[]> {
    const r = (await postJson('openai', this.fetchImpl, `${this.base}/models`, { method: 'GET', headers: this.headers() }, 20_000, signal)) as {
      data?: { id: string }[];
    };
    return (r?.data ?? []).map((m) => m.id).filter((id) => /^(gpt|o\d|chatgpt)/i.test(id)).sort();
  }
}
