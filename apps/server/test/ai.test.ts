import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { device, setup } from './helpers.js';

const plan = {
  title: 'Hàm số bậc hai',
  objectives: { knowledge: ['Nhận biết hàm số bậc hai'], competencies: ['Tư duy toán học'], qualities: ['Chăm chỉ'] },
  materials: { teacher: ['Máy chiếu'], students: ['SGK'] },
  activities: {
    warmUp: { name: 'Khởi động', objective: 'o', content: 'c', product: 'p', durationMinutes: 5, organization: [{ step: 'Chuyển giao', teacher: 't', students: 's' }] },
    knowledge: [{ name: 'Hình thành', objective: 'o', content: 'c', product: 'p', durationMinutes: 20, organization: [{ step: 'Thực hiện', teacher: 't', students: 's' }] }],
    practice: { name: 'Luyện tập', objective: 'o', content: 'c', product: 'p', durationMinutes: 10, organization: [{ step: 'Báo cáo', teacher: 't', students: 's' }] },
    application: { name: 'Vận dụng', objective: 'o', content: 'c', product: 'p', durationMinutes: 10, organization: [{ step: 'Kết luận', teacher: 't', students: 's' }] },
  },
  worksheet: [{ question: 'Đỉnh của $y=x^2$?', answer: '$(0;0)$' }],
};
const questions = {
  questions: [
    { type: 'mcq', level: 'nhan_biet', stem: '$2+2=?$', options: ['3', '4', '5', '6'], answerIndex: 1, explanation: '$2+2=4$' },
    { type: 'mcq', level: 'thong_hieu', stem: '$3 \\cdot 3=?$', options: ['6', '8', '9', '12'], answerIndex: 0, explanation: 'sai cố ý' },
  ],
};
const imageResult = {
  transcription: 'Cho tam giác ABC vuông tại A, AB = 6 cm, AC = 8 cm. Tính BC.',
  figure: { present: false, description: '' },
  givens: [{ name: 'AB', value: '6', unit: 'cm', source: 'text' }, { name: 'AC', value: '8', unit: 'cm', source: 'text' }],
  inferred: [],
  unreadable: [],
  problem: 'Cho tam giác $ABC$ vuông tại $A$, $AB=6$ cm, $AC=8$ cm, góc $B = 37^\\circ$. Tính $BC$.',
  solution: { steps: ['$BC=\\sqrt{36+64}=10$'], answer: '10 cm' },
  confidence: 'high',
};
let lastImageBody: { messages: { content: { image_url: { url: string } }[] }[] } | null = null;
const verify = { results: [{ index: 0, answer: 1, confident: true, note: '' }, { index: 1, answer: 2, confident: true, note: '3·3=9' }] };

/** Máy chủ OpenAI/Gemini giả lập theo đặc tả công khai; điều khiển kịch bản qua biến `script`. */
let script: { openai: 'ok' | 'quota' | 'badjson-once'; calls: string[] } = { openai: 'ok', calls: [] };
let badJsonServed = false;
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fakeAi = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  script.calls.push(url);
  if (url.endsWith('/models') || url.includes('/models?')) {
    return url.includes('openai') ? reply(200, { data: [{ id: 'gpt-4.1-mini' }, { id: 'whisper-1' }] }) : reply(200, { models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] });
  }
  const body = JSON.parse(String(init?.body ?? '{}'));
  const system: string = body.messages?.[0]?.content ?? body.systemInstruction?.parts?.[0]?.text ?? '';
  if (system.includes('đọc ảnh chụp')) lastImageBody = body;
  const content = system.includes('đọc ảnh chụp') ? imageResult : system.includes('TỰ GIẢI') ? verify : system.includes('kế hoạch bài dạy') ? plan : questions;
  if (url.includes('openai')) {
    if (script.openai === 'quota') return reply(429, { error: { message: 'You exceeded your current quota' } });
    if (script.openai === 'badjson-once' && !badJsonServed) {
      badJsonServed = true;
      return reply(200, { choices: [{ message: { content: 'Xin lỗi, đây là giáo án: ...' }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
    }
    return reply(200, { model: body.model, choices: [{ message: { content: JSON.stringify(content) }, finish_reason: 'stop' }], usage: { prompt_tokens: 1000, completion_tokens: 2000 } });
  }
  return reply(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(content) }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 200 }, modelVersion: 'gemini-2.5-flash' });
}) as unknown as typeof fetch;

let t: Awaited<ReturnType<typeof setup>>;
const auth = (tok: string) => ({ Authorization: `Bearer ${tok}` });
let teacher: Awaited<ReturnType<typeof t.newTeacher>>;
const OPENAI_KEY = 'sk-test-ABCDEFGHIJKLMNOP1234';

beforeAll(async () => {
  t = await setup({ OPENAI_BASE_URL: 'https://openai.mock/v1', GEMINI_BASE_URL: 'https://gemini.mock/v1beta' }, { aiFetch: fakeAi });
  teacher = await t.newTeacher();
  const lic = await t.api.post('/api/admin/licenses').set(auth(t.admin.accessToken)).send({ plan: 'standard', durationDays: 30, maxDevices: 1 });
  await t.api.post('/api/licenses/activate').set(auth(teacher.accessToken)).send({ licenseKey: lic.body.created[0].key, device: device('ai') });
});
afterAll(async () => t.db.end());
beforeEach(() => {
  script = { openai: 'ok', calls: [] };
  badJsonServed = false;
});

const lessonReq = { subject: 'Toán', grade: 10, topic: 'Hàm số bậc hai', periods: 1 };

describe('AI gateway (máy chủ)', () => {
  it('báo chưa cấu hình khi chưa có API key', async () => {
    const s = await t.api.get('/api/ai/status').set(auth(teacher.accessToken));
    expect(s.body.ready).toBe(false);
    expect(s.body.message).toMatch(/cấu hình API key/);
    const r = await t.api.post('/api/ai/lesson-plan').set(auth(teacher.accessToken)).send(lessonReq);
    expect(r.status).toBe(503);
    expect(r.body.error.code).toBe('ai_not_configured');
  });

  it('giáo viên không có bản quyền bị từ chối', async () => {
    const other = await t.newTeacher();
    const r = await t.api.post('/api/ai/lesson-plan').set(auth(other.accessToken)).send(lessonReq);
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('license_required');
  });

  it('giáo viên không cấu hình được AI', async () => {
    const r = await t.api.put('/api/admin/ai/keys/openai').set(auth(teacher.accessToken)).send({ apiKey: OPENAI_KEY });
    expect(r.status).toBe(403);
  });

  it('chủ sở hữu kiểm tra key trước khi lưu, lưu key được mã hóa, không bao giờ trả lại key', async () => {
    const test = await t.api.post('/api/admin/ai/test/openai').set(auth(t.admin.accessToken)).send({ apiKey: OPENAI_KEY });
    expect(test.body).toMatchObject({ ok: true, models: ['gpt-4.1-mini'] });
    const save = await t.api.put('/api/admin/ai/keys/openai').set(auth(t.admin.accessToken)).send({ apiKey: OPENAI_KEY });
    expect(save.body.hint).toBe('…1234');
    const raw = await t.db.query('SELECT ciphertext FROM ai_provider_keys');
    expect(Buffer.from(raw.rows[0].ciphertext).toString('utf8')).not.toContain('sk-test');
    const s = await t.api.get('/api/admin/ai/settings').set(auth(t.admin.accessToken));
    expect(JSON.stringify(s.body)).not.toContain(OPENAI_KEY);
    expect(s.body.keys.openai).toMatchObject({ configured: true, hint: '…1234' });
    const audit = await t.db.query("SELECT detail FROM audit_logs WHERE action = 'ai.key.set'");
    expect(JSON.stringify(audit.rows)).not.toContain(OPENAI_KEY);
    const st = await t.api.get('/api/ai/status').set(auth(teacher.accessToken));
    expect(st.body.ready).toBe(true);
  });

  it('soạn giáo án, ghi nhật ký sử dụng và chi phí', async () => {
    await t.api.put('/api/admin/ai/settings').set(auth(t.admin.accessToken)).send({
      enabled: true, primaryProvider: 'openai', fallbackProvider: null, openaiModel: 'gpt-4.1-mini', geminiModel: 'gemini-2.5-flash',
      temperature: 0.4, maxOutputTokens: 8000, dailyRequestsPerUser: 50, monthlyBudgetUsd: 0, prices: { 'gpt-4.1-mini': { input: 0.4, output: 1.6 } },
    });
    const r = await t.api.post('/api/ai/lesson-plan').set(auth(teacher.accessToken)).send(lessonReq);
    expect(r.status).toBe(200);
    expect(r.body.plan.title).toBe('Hàm số bậc hai');
    expect(r.body.plan.activities.knowledge).toHaveLength(1);
    expect(r.body.meta).toMatchObject({ provider: 'openai', inputTokens: 1000, outputTokens: 2000 });
    const u = await t.db.query('SELECT cost_usd::float c, success FROM ai_usage WHERE request_id = $1', [r.body.requestId]);
    expect(u.rows[0]).toEqual({ c: (1000 * 0.4 + 2000 * 1.6) / 1e6, success: true });
  });

  it('tự sửa khi AI trả sai định dạng JSON', async () => {
    script.openai = 'badjson-once';
    const r = await t.api.post('/api/ai/lesson-plan').set(auth(teacher.accessToken)).send(lessonReq);
    expect(r.status).toBe(200);
    const u = await t.db.query('SELECT feature FROM ai_usage WHERE request_id = $1 ORDER BY id', [r.body.requestId]);
    expect(u.rows.map((x) => x.feature)).toEqual(['lesson_plan', 'lesson_plan.repair']);
  });

  it('sinh câu hỏi + kiểm chứng phát hiện đáp án sai', async () => {
    const r = await t.api.post('/api/ai/questions').set(auth(teacher.accessToken)).send({
      subject: 'Toán', grade: 6, topic: 'Phép nhân', distribution: [{ type: 'mcq', level: 'nhan_biet', count: 2 }],
    });
    expect(r.status).toBe(200);
    expect(r.body.questions).toHaveLength(2);
    expect(r.body.verification).toBe('done');
    const errs = r.body.issues.filter((i: { index: number; severity: string }) => i.index === 1 && i.severity === 'error');
    expect(errs[0].message).toMatch(/chọn phương án C nhưng đáp án là A/);
    expect(r.body.issues.some((i: { index: number }) => i.index === 0)).toBe(false);
  });

  it('ảnh → bài toán: gửi ảnh tới AI, phát hiện số liệu bịa, chỉ giải khi được yêu cầu', async () => {
    const png = Buffer.alloc(3000, 1).toString('base64');
    const r = await t.api.post('/api/ai/image-problem').set(auth(teacher.accessToken)).send({ image: { mimeType: 'image/png', base64: png }, ocrText: 'AB = 6 cm, AC = 8 cm' });
    expect(r.status).toBe(200);
    expect(lastImageBody!.messages[1]!.content[1]!.image_url.url).toBe(`data:image/png;base64,${png}`);
    expect(r.body.result.solution).toBeNull();
    expect(r.body.issues.some((i: { severity: string; message: string }) => i.severity === 'error' && i.message.includes('37'))).toBe(true);
    const solved = await t.api.post('/api/ai/image-problem').set(auth(teacher.accessToken)).send({ image: { mimeType: 'image/png', base64: png }, task: 'solve' });
    expect(solved.body.result.solution.answer).toBe('10 cm');
    const usage = await t.db.query("SELECT count(*)::int AS n FROM ai_usage WHERE feature = 'image_problem' AND success");
    expect(usage.rows[0].n).toBe(2);
  });

  it('ảnh: chưa đăng nhập bị chặn trước khi đọc thân lớn; ảnh > 12 MB bị từ chối; loại ảnh sai bị từ chối', async () => {
    const big = 'A'.repeat(13 * 1024 * 1024);
    const anon = await t.api.post('/api/ai/image-problem').send({ image: { mimeType: 'image/png', base64: big } });
    expect(anon.status).toBe(401);
    const tooBig = await t.api.post('/api/ai/image-problem').set(auth(teacher.accessToken)).send({ image: { mimeType: 'image/png', base64: big } });
    expect(tooBig.status).toBe(413);
    const gif = await t.api.post('/api/ai/image-problem').set(auth(teacher.accessToken)).send({ image: { mimeType: 'image/gif', base64: 'R0lGOD'.padEnd(200, 'A') } });
    expect(gif.status).toBe(400);
    const otherRoute = await t.api.post('/api/ai/questions').set(auth(teacher.accessToken)).send({ sourceText: 'x'.repeat(1_100_000) });
    expect(otherRoute.status).toBe(413);
  });

  it('chuyển sang Gemini khi OpenAI hết hạn mức', async () => {
    await t.api.put('/api/admin/ai/keys/gemini').set(auth(t.admin.accessToken)).send({ apiKey: 'AIza-test-gemini-key-9999' });
    const s = (await t.api.get('/api/admin/ai/settings').set(auth(t.admin.accessToken))).body.settings;
    await t.api.put('/api/admin/ai/settings').set(auth(t.admin.accessToken)).send({ ...s, fallbackProvider: 'gemini', updatedAt: undefined });
    script.openai = 'quota';
    const r = await t.api.post('/api/ai/lesson-plan').set(auth(teacher.accessToken)).send(lessonReq);
    expect(r.status).toBe(200);
    expect(r.body.meta.provider).toBe('gemini');
    expect(script.calls.filter((c) => c.includes('openai'))).toHaveLength(1);
    const u = await t.db.query('SELECT provider, success, error_code FROM ai_usage WHERE request_id = $1 ORDER BY id', [r.body.requestId]);
    expect(u.rows).toEqual([{ provider: 'openai', success: false, error_code: 'quota_exceeded' }, { provider: 'gemini', success: true, error_code: null }]);
  });

  it('giới hạn lượt theo ngày và ngân sách tháng', async () => {
    const s = (await t.api.get('/api/admin/ai/settings').set(auth(t.admin.accessToken))).body.settings;
    const used = await t.db.query("SELECT count(DISTINCT request_id)::int n FROM ai_usage WHERE user_id = $1 AND created_at >= date_trunc('day', now())", [teacher.user.id]);
    await t.api.put('/api/admin/ai/settings').set(auth(t.admin.accessToken)).send({ ...s, updatedAt: undefined, dailyRequestsPerUser: used.rows[0].n });
    const r = await t.api.post('/api/ai/lesson-plan').set(auth(teacher.accessToken)).send(lessonReq);
    expect(r.status).toBe(429);
    expect(r.body.error.code).toBe('ai_daily_limit');
    await t.api.put('/api/admin/ai/settings').set(auth(t.admin.accessToken)).send({ ...s, updatedAt: undefined, dailyRequestsPerUser: 0, monthlyBudgetUsd: 0.001 });
    const r2 = await t.api.post('/api/ai/lesson-plan').set(auth(teacher.accessToken)).send(lessonReq);
    expect(r2.body.error.code).toBe('ai_budget_exceeded');
    const usage = await t.api.get('/api/admin/ai/usage').set(auth(t.admin.accessToken));
    expect(usage.body.monthCostUsd).toBeGreaterThan(0);
    expect(usage.body.byModel.length).toBeGreaterThan(0);
  });

  it('kiểm tra đầu vào', async () => {
    const r = await t.api.post('/api/ai/questions').set(auth(teacher.accessToken)).send({ subject: 'Toán', grade: 13, topic: 'x', distribution: [] });
    expect(r.status).toBe(400);
    const bad = await t.api.put('/api/admin/ai/settings').set(auth(t.admin.accessToken)).send({ primaryProvider: 'openai', fallbackProvider: 'openai' });
    expect(bad.status).toBe(400);
  });
});
