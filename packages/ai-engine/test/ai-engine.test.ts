import { describe, expect, it } from 'vitest';
import {
  AiError, AiGateway, GeminiProvider, OpenAiProvider, checkQuestions, compareVerification, extractJson, parseWithSchema,
  questionListSchema, type Question,
} from '../src/index.js';

type Call = { url: string; init: RequestInit };
function fakeFetch(responses: (Response | Error)[], calls: Call[] = []) {
  return Object.assign(
    async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      const r = responses.shift();
      if (!r) throw new Error('no more responses');
      if (r instanceof Error) throw r;
      return r;
    },
    { calls },
  ) as unknown as typeof fetch & { calls: Call[] };
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const openAiOk = (content: string) => json(200, { model: 'gpt-x', choices: [{ message: { content }, finish_reason: 'stop' }], usage: { prompt_tokens: 11, completion_tokens: 22 } });
const geminiOk = (text: string) => json(200, { candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 7 }, modelVersion: 'gemini-x' });
const noSleep = async () => undefined;

describe('OpenAiProvider', () => {
  it('gửi đúng định dạng Chat Completions và đọc usage', async () => {
    const calls: Call[] = [];
    const p = new OpenAiProvider({ apiKey: 'sk-test', fetchImpl: fakeFetch([openAiOk('{"a":1}')], calls) });
    const r = await p.generate({ system: 'S', prompt: 'P', json: true, temperature: 0.3, model: 'gpt-4.1-mini' });
    expect(r).toMatchObject({ text: '{"a":1}', inputTokens: 11, outputTokens: 22, provider: 'openai' });
    expect(calls[0]!.url).toBe('https://api.openai.com/v1/chat/completions');
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body).toMatchObject({ model: 'gpt-4.1-mini', response_format: { type: 'json_object' }, temperature: 0.3 });
    expect(body.messages[0]).toEqual({ role: 'system', content: 'S' });
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe('Bearer sk-test');
  });
  it('không gửi temperature cho mô hình suy luận', async () => {
    const calls: Call[] = [];
    await new OpenAiProvider({ apiKey: 'k', fetchImpl: fakeFetch([openAiOk('x')], calls) }).generate({ system: 'S', prompt: 'P', temperature: 0.5, model: 'gpt-5-mini' });
    expect(JSON.parse(String(calls[0]!.init.body)).temperature).toBeUndefined();
  });
  it('ánh xạ lỗi 401 / 429 quota / 500 và không lộ key', async () => {
    const mk = (r: Response) => new OpenAiProvider({ apiKey: 'sk-secret-123', fetchImpl: fakeFetch([r]) }).generate({ system: '', prompt: '', model: 'm' });
    const e401 = await mk(json(401, { error: { message: 'Incorrect API key' } })).catch((e) => e);
    expect(e401).toBeInstanceOf(AiError);
    expect(e401.code).toBe('auth_failed');
    expect(e401.message).not.toContain('sk-secret-123');
    expect((await mk(json(429, { error: { message: 'You exceeded your current quota' } })).catch((e) => e)).code).toBe('quota_exceeded');
    expect((await mk(json(429, { error: { message: 'Rate limit reached' } })).catch((e) => e)).code).toBe('rate_limited');
    expect((await mk(json(503, {})).catch((e) => e)).code).toBe('unavailable');
  });
  it('phát hiện phản hồi bị cắt', async () => {
    const r = json(200, { choices: [{ message: { content: '{"a":' }, finish_reason: 'length' }] });
    const e = await new OpenAiProvider({ apiKey: 'k', fetchImpl: fakeFetch([r]) }).generate({ system: '', prompt: '', model: 'm' }).catch((x) => x);
    expect(e.code).toBe('invalid_output');
  });
});

describe('GeminiProvider', () => {
  it('gửi đúng định dạng generateContent, key ở header', async () => {
    const calls: Call[] = [];
    const p = new GeminiProvider({ apiKey: 'AIza-test', fetchImpl: fakeFetch([geminiOk('xin chào')], calls) });
    const r = await p.generate({ system: 'S', prompt: 'P', json: true, model: 'gemini-2.5-flash' });
    expect(r).toMatchObject({ text: 'xin chào', inputTokens: 5, outputTokens: 7, provider: 'gemini', model: 'gemini-x' });
    expect(calls[0]!.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
    expect(calls[0]!.url).not.toContain('AIza');
    expect((calls[0]!.init.headers as Record<string, string>)['x-goog-api-key']).toBe('AIza-test');
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body.systemInstruction.parts[0].text).toBe('S');
    expect(body.generationConfig.responseMimeType).toBe('application/json');
  });
  it('bỏ phần "thought" và báo chặn an toàn', async () => {
    const thought = json(200, { candidates: [{ content: { parts: [{ text: 'nghĩ...', thought: true }, { text: 'kết quả' }] }, finishReason: 'STOP' }] });
    expect((await new GeminiProvider({ apiKey: 'k', fetchImpl: fakeFetch([thought]) }).generate({ system: '', prompt: '', model: 'm' })).text).toBe('kết quả');
    const blocked = json(200, { promptFeedback: { blockReason: 'SAFETY' } });
    const e = await new GeminiProvider({ apiKey: 'k', fetchImpl: fakeFetch([blocked]) }).generate({ system: '', prompt: '', model: 'm' }).catch((x) => x);
    expect(e.code).toBe('content_blocked');
  });
  it('liệt kê mô hình hỗ trợ generateContent', async () => {
    const r = json(200, { models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }, { name: 'models/embedding-001', supportedGenerationMethods: ['embedContent'] }] });
    expect(await new GeminiProvider({ apiKey: 'k', fetchImpl: fakeFetch([r]) }).listModels()).toEqual(['gemini-2.5-flash']);
  });
});

describe('AiGateway', () => {
  it('thử lại lỗi tạm thời rồi thành công', async () => {
    const f = fakeFetch([json(503, {}), json(429, { error: { message: 'rate limit' } }), openAiOk('ok')]);
    const attempts: string[] = [];
    const g = new AiGateway({ primary: { provider: new OpenAiProvider({ apiKey: 'k', fetchImpl: f }), model: 'm' }, sleep: noSleep, onAttempt: (a) => attempts.push(a.error?.code ?? 'ok') });
    expect((await g.generate({ system: '', prompt: '' })).text).toBe('ok');
    expect(attempts).toEqual(['unavailable', 'rate_limited', 'ok']);
  });
  it('chuyển sang Gemini khi OpenAI hết hạn mức (không thử lại vô ích)', async () => {
    const fo = fakeFetch([json(429, { error: { message: 'insufficient_quota' } })]);
    const fg = fakeFetch([geminiOk('từ gemini')]);
    const g = new AiGateway({
      primary: { provider: new OpenAiProvider({ apiKey: 'k', fetchImpl: fo }), model: 'm' },
      fallback: { provider: new GeminiProvider({ apiKey: 'k', fetchImpl: fg }), model: 'g' },
      sleep: noSleep,
    });
    const r = await g.generate({ system: '', prompt: '' });
    expect(r.provider).toBe('gemini');
    expect(fo.calls).toHaveLength(1);
  });
  it('ném lỗi cuối cùng khi mọi nhà cung cấp lỗi', async () => {
    const g = new AiGateway({ primary: { provider: new OpenAiProvider({ apiKey: 'k', fetchImpl: fakeFetch([json(401, {})]) }), model: 'm' }, sleep: noSleep });
    await expect(g.generate({ system: '', prompt: '' })).rejects.toMatchObject({ code: 'auth_failed' });
  });
  it('timeout được ánh xạ', async () => {
    const slow = (async (_u: unknown, init?: RequestInit) =>
      new Promise((_r, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('aborted'))))) as unknown as typeof fetch;
    const e = await new OpenAiProvider({ apiKey: 'k', fetchImpl: slow, timeoutMs: 30 }).generate({ system: '', prompt: '', model: 'm' }).catch((x) => x);
    expect(e.code).toBe('timeout');
  });
});

describe('JSON & kiểm tra nhất quán câu hỏi', () => {
  it('trích JSON trong code fence/văn bản thừa', () => {
    expect(extractJson('Đây:\n```json\n{"a":[1,2]}\n```')).toEqual({ a: [1, 2] });
    expect(extractJson('kết quả {"b":true} hết')).toEqual({ b: true });
    expect(() => extractJson('không có json')).toThrow(AiError);
  });
  it('schema từ chối câu hỏi sai cấu trúc', () => {
    expect(() => parseWithSchema('{"questions":[{"type":"mcq","level":"nhan_biet","stem":"x"}]}', questionListSchema)).toThrow(/sai cấu trúc/);
  });
  it('phát hiện lỗi đáp án, trùng lặp, LaTeX, chỗ trống', () => {
    const qs: Question[] = [
      { type: 'mcq', level: 'nhan_biet', stem: 'Tính $\\frac{1}{2}+\\frac{1}{2}$', options: ['1', '2', '1', '0'], answerIndex: 4, explanation: '' },
      { type: 'mcq', level: 'nhan_biet', stem: 'Tính  $\\frac{1}{2}+\\frac{1}{2}$', options: ['1', '2', '3', '0'], answerIndex: 0, explanation: '' },
      { type: 'fill_blank', level: 'thong_hieu', stem: 'Thủ đô Việt Nam là ___ và ___', answers: ['Hà Nội'], explanation: '' },
      { type: 'short_answer', level: 'van_dung', stem: 'Giá trị $x^{2 = 4$', answer: '2', explanation: '' },
      { type: 'essay', level: 'van_dung_cao', stem: 'Chứng minh...', points: 2, rubric: [{ criterion: 'a', points: 1 }, { criterion: 'b', points: 0.5 }], sampleAnswer: '...', explanation: '' },
    ];
    const issues = checkQuestions(qs);
    const msgs = (i: number) => issues.filter((x) => x.index === i).map((x) => x.message).join(' | ');
    expect(msgs(0)).toMatch(/vượt quá số phương án/);
    expect(msgs(0)).toMatch(/phương án trùng/);
    expect(msgs(1)).toMatch(/Trùng nội dung với câu 1/);
    expect(msgs(2)).toMatch(/Số chỗ trống \(2\) khác số đáp án \(1\)/);
    expect(msgs(3)).toMatch(/LaTeX/);
    expect(msgs(4)).toMatch(/Tổng điểm thang chấm/);
  });
  it('so khớp kết quả kiểm chứng', () => {
    const qs: Question[] = [
      { type: 'mcq', level: 'nhan_biet', stem: '1+1=?', options: ['1', '2', '3', '4'], answerIndex: 1, explanation: '' },
      { type: 'true_false', level: 'thong_hieu', stem: 'Xét', statements: [{ text: 'a', correct: true }, { text: 'b', correct: false }], explanation: '' },
    ];
    const issues = compareVerification(qs, { results: [{ index: 0, answer: 2, confident: true, note: '' }, { index: 1, answer: [true, true], confident: false, note: 'mơ hồ' }] });
    expect(issues.map((i) => i.message).join('\n')).toMatch(/chọn phương án C nhưng đáp án là B/);
    expect(issues.some((i) => i.index === 1 && /ý b/.test(i.message))).toBe(true);
    expect(issues.some((i) => i.index === 1 && /mơ hồ/.test(i.message))).toBe(true);
  });
});
