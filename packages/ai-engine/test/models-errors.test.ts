import { describe, expect, it } from 'vitest';
import { AiError, AiGateway, GeminiProvider, OpenAiProvider, pickModel } from '../src/index.js';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const once = (r: Response) => (async () => r) as unknown as typeof fetch;

describe('Chọn mô hình thay thế', () => {
  it('Gemini: lấy bản flash ổn định mới nhất, bỏ lite/preview/image', () => {
    const list = ['gemini-2.0-flash', 'gemini-2.5-flash-lite', 'gemini-3.5-flash-preview-09', 'gemini-3-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-image', 'gemini-3.5-pro', 'gemini-flash-latest'];
    expect(pickModel('gemini', list)).toBe('gemini-3.5-flash');
    expect(pickModel('gemini', ['gemini-flash-latest', 'gemini-3-pro'])).toBe('gemini-flash-latest');
    expect(pickModel('gemini', ['gemini-3-pro', 'gemini-2.5-pro'])).toBe('gemini-3-pro');
    expect(pickModel('gemini', [])).toBeNull();
  });
  it('giữ mô hình đang chọn nếu vẫn còn trong danh sách', () => {
    expect(pickModel('gemini', ['gemini-2.5-flash', 'gemini-3.5-flash'], 'gemini-2.5-flash')).toBe('gemini-2.5-flash');
  });
  it('OpenAI: gpt-<phiên bản>-mini mới nhất, rồi gpt-<phiên bản>', () => {
    expect(pickModel('openai', ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-5-mini', 'gpt-5.1-mini', 'gpt-5.1', 'gpt-realtime-mini'])).toBe('gpt-5.1-mini');
    expect(pickModel('openai', ['gpt-5', 'gpt-4.1', 'gpt-image-1'])).toBe('gpt-5');
  });
});

describe('Nhận diện lỗi nhà cung cấp', () => {
  it('Gemini key sai (HTTP 400 API_KEY_INVALID) => auth_failed', async () => {
    const body = { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' }] } };
    const e = await new GeminiProvider({ apiKey: 'AIza-bad', fetchImpl: once(json(400, body)) }).generate({ system: '', prompt: '', model: 'm' }).then(() => { throw new Error('phải lỗi'); }, (x: AiError) => x);
    expect(e.code).toBe('auth_failed');
  });
  it('Gemini 429 theo phút có RetryInfo => rate_limited + thời gian chờ; theo ngày => quota_exceeded', async () => {
    const perMin = { error: { code: 429, message: 'You exceeded your current quota, please check your plan and billing details.', details: [
      { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier' }] },
      { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '37s' },
    ] } };
    const e1 = await new GeminiProvider({ apiKey: 'k', fetchImpl: once(json(429, perMin)) }).generate({ system: '', prompt: '', model: 'm' }).then(() => { throw new Error('phải lỗi'); }, (x: AiError) => x);
    expect(e1.code).toBe('rate_limited');
    expect(e1.retryAfterMs).toBe(37000);
    const perDay = { error: { code: 429, message: 'You exceeded your current quota', details: [
      { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] },
      { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '20s' },
    ] } };
    const e2 = await new GeminiProvider({ apiKey: 'k', fetchImpl: once(json(429, perDay)) }).generate({ system: '', prompt: '', model: 'm' }).then(() => { throw new Error('phải lỗi'); }, (x: AiError) => x);
    expect(e2.code).toBe('quota_exceeded');
  });
  it('phản hồi bị cắt được đánh dấu truncated (kể cả khi mô hình suy luận trả nội dung rỗng)', async () => {
    const g = json(200, { candidates: [{ content: { parts: [{ text: 'nghĩ…', thought: true }] }, finishReason: 'MAX_TOKENS' }] });
    const e1 = await new GeminiProvider({ apiKey: 'k', fetchImpl: once(g) }).generate({ system: '', prompt: '', model: 'm' }).then(() => { throw new Error('phải lỗi'); }, (x: AiError) => x);
    expect(e1).toMatchObject({ code: 'invalid_output', truncated: true });
    const o = json(200, { choices: [{ message: { content: '' }, finish_reason: 'length' }] });
    const e2 = await new OpenAiProvider({ apiKey: 'k', fetchImpl: once(o) }).generate({ system: '', prompt: '', model: 'gpt-5-mini' }).catch((x: AiError) => x);
    expect(e2).toMatchObject({ code: 'invalid_output', truncated: true });
  });
  it('gateway đợi đúng thời gian RetryInfo gợi ý (≤ 65 giây) rồi thử lại', async () => {
    const waits: number[] = [];
    let n = 0;
    const provider = {
      id: 'gemini' as const,
      listModels: async () => [],
      generate: async () => {
        if (n++ === 0) throw new AiError('rate_limited', 'x', 'gemini', 429, 30_000);
        return { text: 'ok', provider: 'gemini' as const, model: 'm', inputTokens: 0, outputTokens: 0, latencyMs: 0 };
      },
    };
    const gw = new AiGateway({ primary: { provider, model: 'm' }, sleep: async (ms) => void waits.push(ms) });
    expect((await gw.generate({ system: '', prompt: '' })).text).toBe('ok');
    expect(waits[0]).toBe(30_000);
  });
});
