import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { device, setup } from './helpers.js';

/**
 * Tình huống thật của giáo viên: chỉ có key Gemini, mô hình mặc định bị Google ngừng (404),
 * phản hồi dài bị cắt vì hết token. Máy chủ phải tự xử lý thay vì báo lỗi khó hiểu.
 */
const plan = {
  title: 'Hàm số bậc hai',
  objectives: { knowledge: ['k'], competencies: ['c'], qualities: ['q'] },
  materials: { teacher: ['Máy chiếu'], students: ['SGK'] },
  activities: {
    warmUp: { name: 'Khởi động', objective: 'o', content: 'c', product: 'p', durationMinutes: 5, organization: [{ step: 's', teacher: 't', students: 's' }] },
    knowledge: [{ name: 'Hình thành', objective: 'o', content: 'c', product: 'p', durationMinutes: 20, organization: [{ step: 's', teacher: 't', students: 's' }] }],
    practice: { name: 'Luyện tập', objective: 'o', content: 'c', product: 'p', durationMinutes: 10, organization: [{ step: 's', teacher: 't', students: 's' }] },
    application: { name: 'Vận dụng', objective: 'o', content: 'c', product: 'p', durationMinutes: 10, organization: [{ step: 's', teacher: 't', students: 's' }] },
  },
};
const ALIVE = 'gemini-3.5-flash';
const reqs: { model: string; maxOutputTokens: number }[] = [];
let truncateNext = 0;
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fakeGemini = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  if (url.includes('/models?')) {
    return reply(200, { models: [ALIVE, 'gemini-3.5-flash-lite', 'gemini-3.5-pro', 'text-embedding-005'].map((m) => ({ name: `models/${m}`, supportedGenerationMethods: m.startsWith('text') ? ['embedContent'] : ['generateContent'] })) });
  }
  const model = decodeURIComponent(url.match(/models\/([^:]+):generateContent/)![1]!);
  const body = JSON.parse(String(init?.body ?? '{}'));
  reqs.push({ model, maxOutputTokens: body.generationConfig.maxOutputTokens });
  if (model !== ALIVE) return reply(404, { error: { code: 404, message: `models/${model} is not found for API version v1beta`, status: 'NOT_FOUND' } });
  if (truncateNext > 0) {
    truncateNext--;
    return reply(200, { candidates: [{ content: { parts: [{ text: '{"title": "Hàm' }] }, finishReason: 'MAX_TOKENS' }] });
  }
  return reply(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(plan) }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1 }, modelVersion: ALIVE });
}) as unknown as typeof fetch;

let t: Awaited<ReturnType<typeof setup>>;
let teacher: Awaited<ReturnType<typeof t.newTeacher>>;
const auth = (tok: string) => ({ Authorization: `Bearer ${tok}` });
const lessonReq = { subject: 'Toán', grade: 10, topic: 'Hàm số bậc hai', periods: 1 };

beforeAll(async () => {
  t = await setup({ GEMINI_BASE_URL: 'https://gemini.mock/v1beta' }, { aiFetch: fakeGemini });
  teacher = await t.newTeacher();
  const lic = await t.api.post('/api/admin/licenses').set(auth(t.admin.accessToken)).send({ plan: 'standard', durationDays: 30, maxDevices: 1 });
  await t.api.post('/api/licenses/activate').set(auth(teacher.accessToken)).send({ licenseKey: lic.body.created[0].key, device: device('heal') });
});
afterAll(async () => t.db.end());

describe('AI tự phục hồi cấu hình', () => {
  it('mặc định mới: 16000 token đầu ra', async () => {
    const s = await t.api.get('/api/admin/ai/settings').set(auth(t.admin.accessToken));
    expect(s.body.settings.maxOutputTokens).toBe(16000);
  });

  it('chỉ lưu key Gemini (nhà cung cấp chính đang là OpenAI) => tự dùng Gemini và đổi mô hình đã ngừng sang mô hình còn hoạt động', async () => {
    await t.db.query("UPDATE ai_settings SET primary_provider = 'openai', gemini_model = 'gemini-2.5-flash'");
    const save = await t.api.put('/api/admin/ai/keys/gemini').set(auth(t.admin.accessToken)).send({ apiKey: 'AIza-test-gemini-key-0001' });
    expect(save.body).toMatchObject({ ok: true, model: ALIVE });
    const s = await t.api.get('/api/admin/ai/settings').set(auth(t.admin.accessToken));
    expect(s.body.settings).toMatchObject({ primaryProvider: 'gemini', geminiModel: ALIVE });
    const st = await t.api.get('/api/ai/status').set(auth(teacher.accessToken));
    expect(st.body).toMatchObject({ ready: true, primaryProvider: 'gemini' });
    const a = await t.db.query("SELECT detail FROM audit_logs WHERE action = 'ai.model.auto'");
    expect(a.rows[0].detail).toMatchObject({ provider: 'gemini', from: 'gemini-2.5-flash', to: ALIVE });
  });

  it('mô hình bị ngừng giữa chừng (404) => tự chọn mô hình khác và soạn được giáo án', async () => {
    await t.db.query("UPDATE ai_settings SET gemini_model = 'gemini-2.5-flash'");
    reqs.length = 0;
    const r = await t.api.post('/api/ai/lesson-plan').set(auth(teacher.accessToken)).send(lessonReq);
    expect(r.status).toBe(200);
    expect(r.body.meta.model).toBe(ALIVE);
    expect(reqs.map((x) => x.model)).toEqual(['gemini-2.5-flash', ALIVE]);
  });

  it('phản hồi bị cắt => thử lại với giới hạn token gấp đôi', async () => {
    reqs.length = 0;
    truncateNext = 1;
    const r = await t.api.post('/api/ai/lesson-plan').set(auth(teacher.accessToken)).send(lessonReq);
    expect(r.status).toBe(200);
    expect(reqs.map((x) => x.maxOutputTokens)).toEqual([16000, 32000]);
  });

  it('bị cắt cả khi đã nới giới hạn => báo lỗi dễ hiểu, không treo', async () => {
    truncateNext = 10;
    const r = await t.api.post('/api/ai/lesson-plan').set(auth(teacher.accessToken)).send(lessonReq);
    truncateNext = 0;
    expect(r.status).toBe(502);
    expect(r.body.error.code).toBe('ai_invalid_output');
  });

  it('nút "Tự chọn mô hình" trả mô hình còn hoạt động', async () => {
    const r = await t.api.post('/api/admin/ai/auto-model/gemini').set(auth(t.admin.accessToken));
    expect(r.body.model).toBe(ALIVE);
  });
});
