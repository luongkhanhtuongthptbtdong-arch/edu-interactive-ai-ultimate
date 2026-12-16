import { AiError, type AiProvider, type GenerateRequest, type GenerateResult } from '../types.js';
import { postJson, type FetchLike } from './http.js';

export interface GeminiOptions {
  apiKey: string;
  baseUrl?: string; // mặc định https://generativelanguage.googleapis.com/v1beta
  timeoutMs?: number;
  fetchImpl?: FetchLike;
}

interface GenerateContentResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  modelVersion?: string;
}

export class GeminiProvider implements AiProvider {
  readonly id = 'gemini' as const;
  private base: string;
  private fetchImpl: FetchLike;
  constructor(private opts: GeminiOptions) {
    this.base = (opts.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }
  // API key gửi qua header, không đặt trên URL (tránh lọt vào log proxy).
  private headers() {
    return { 'x-goog-api-key': this.opts.apiKey };
  }

  async generate(req: GenerateRequest, signal?: AbortSignal): Promise<GenerateResult> {
    const t0 = Date.now();
    const generationConfig: Record<string, unknown> = { maxOutputTokens: req.maxOutputTokens ?? 8000 };
    if (req.temperature !== undefined) generationConfig.temperature = req.temperature;
    if (req.json) generationConfig.responseMimeType = 'application/json';
    const body = {
      systemInstruction: { parts: [{ text: req.system }] },
      contents: [
        {
          role: 'user',
          parts: [{ text: req.prompt }, ...(req.images ?? []).map((im) => ({ inlineData: { mimeType: im.mimeType, data: im.base64 } }))],
        },
      ],
      generationConfig,
    };
    const model = req.model.replace(/^models\//, '');
    const r = (await postJson(
      'gemini',
      this.fetchImpl,
      `${this.base}/models/${encodeURIComponent(model)}:generateContent`,
      { headers: this.headers(), body },
      this.opts.timeoutMs ?? 180_000,
      signal,
    )) as GenerateContentResponse;
    if (r?.promptFeedback?.blockReason) throw new AiError('content_blocked', `gemini: yêu cầu bị chặn (${r.promptFeedback.blockReason})`, 'gemini');
    const cand = r?.candidates?.[0];
    if (cand?.finishReason === 'SAFETY' || cand?.finishReason === 'PROHIBITED_CONTENT')
      throw new AiError('content_blocked', `gemini: phản hồi bị chặn (${cand.finishReason})`, 'gemini');
    const text = (cand?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('');
    if (!text.trim()) throw new AiError('invalid_output', 'gemini: phản hồi rỗng', 'gemini');
    if (cand?.finishReason === 'MAX_TOKENS') throw new AiError('invalid_output', 'gemini: phản hồi bị cắt do vượt giới hạn token đầu ra', 'gemini');
    return {
      text,
      provider: 'gemini',
      model: r.modelVersion ?? model,
      inputTokens: r.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: (r.usageMetadata?.candidatesTokenCount ?? 0) + (r.usageMetadata?.thoughtsTokenCount ?? 0),
      latencyMs: Date.now() - t0,
    };
  }

  async listModels(signal?: AbortSignal): Promise<string[]> {
    const r = (await postJson('gemini', this.fetchImpl, `${this.base}/models?pageSize=200`, { method: 'GET', headers: this.headers() }, 20_000, signal)) as {
      models?: { name: string; supportedGenerationMethods?: string[] }[];
    };
    return (r?.models ?? [])
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m) => m.name.replace(/^models\//, ''))
      .sort();
  }
}
