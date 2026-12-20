import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { activitySlide, blankSlide, slideSchema, type Slide } from '@edu/document-export/slides';
import { device, setup } from './helpers.js';
import { attachLiveHub } from '../src/live/ws-hub.js';

/** Trình chiếu kèm lớp học (kiểu ClassPoint): điện thoại nhận slide đang chiếu + hoạt động bình chọn/đám mây từ/trả lời mở. */
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
type T = Awaited<ReturnType<typeof setup>>;
let t: T;
let teacher: { accessToken: string };
let other: { accessToken: string };
let server: http.Server;
let hub: ReturnType<typeof attachLiveHub>;
let wsUrl: string;

// PNG 1×1 hợp lệ
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function licensed() {
  const tc = await t.newTeacher();
  const lic = await t.api.post('/api/admin/licenses').set(auth(t.admin.accessToken)).send({ plan: 'standard', durationDays: 30, maxDevices: 1 });
  const a = await t.api.post('/api/licenses/activate').set(auth(tc.accessToken)).send({ licenseKey: lic.body.created[0].key, device: device(tc.email) });
  expect(a.status).toBe(200);
  return tc;
}

beforeAll(async () => {
  t = await setup();
  teacher = await licensed();
  other = await licensed();
  server = http.createServer(t.app);
  hub = attachLiveHub(server, t.ctx);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  wsUrl = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/ws/live`;
});
afterAll(async () => {
  hub.close();
  await new Promise((r) => server.close(r));
  await t.db.end();
});

function deck(): Slide[] {
  const title = slideSchema.parse({ ...blankSlide('title'), title: 'Hàm số bậc hai', subtitle: 'Toán 10', notes: 'GHI CHÚ RIÊNG GV' });
  const img = slideSchema.parse({ ...blankSlide('image'), title: 'Đồ thị', imageId: 'lib-123', body: 'Parabol' });
  const mcq = activitySlide({ type: 'mcq', level: 'nhan_biet', stem: 'Đỉnh của $y=x^2$?', explanation: 'Đỉnh O', options: ['(0;0)', '(1;1)', '(0;1)', '(1;0)'], answerIndex: 0 }, 'Câu hỏi nhanh');
  const wc = activitySlide({ type: 'word_cloud', stem: 'Một từ mô tả parabol', maxWords: 2 }, 'Khởi động');
  const poll = activitySlide({ type: 'poll', stem: 'Em hiểu bài đến đâu?', options: ['Rất rõ', 'Tạm được', 'Chưa hiểu'] }, 'Bình chọn');
  const open = activitySlide({ type: 'open_text', stem: 'Em còn thắc mắc gì?' }, 'Hỏi đáp');
  return [title, img, mcq, wc, poll, open];
}

async function play(code: string, name: string) {
  const j = await t.api.post('/api/play/join').send({ code, name });
  expect(j.status).toBe(201);
  return j.body.token as string;
}

describe('trình chiếu kèm lớp học', () => {
  it('tạo phiên từ bài trình chiếu; slide gửi học sinh không có ghi chú, không có đáp án', async () => {
    const slides = deck();
    const r = await t.api.post('/api/live/sessions').set(auth(teacher.accessToken)).send({
      title: 'Hàm số bậc hai', mode: 'open', deck: { theme: 'light', slides },
      questions: slides.map((s, i) => ({ s, i })).filter((x) => x.s.layout === 'activity').map((x) => ({ question: x.s.activity, slideIndex: x.i })),
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ slideCount: 6, currentSlide: 0, maxSlide: 0 });
    expect(r.body.questions.map((q: { slideIndex: number; points: number }) => [q.slideIndex, q.points])).toEqual([[2, 0.25], [3, 0], [4, 0], [5, 0]]);
    const id = r.body.id as string;
    const code = r.body.joinCode as string;

    const tok = await play(code, 'An');
    const st = await t.api.get('/api/play/state').set('X-Participant-Token', tok);
    expect(st.body.slides).toMatchObject({ current: 0, max: 0, total: 6, theme: 'light' });
    expect(st.body.slides.slide.title).toBe('Hàm số bậc hai');
    expect(JSON.stringify(st.body)).not.toContain('GHI CHÚ RIÊNG');
    // Chưa chiếu tới thì không xem trước được
    expect((await t.api.get('/api/play/slide/2').set('X-Participant-Token', tok)).status).toBe(404);

    // Học sinh nhận sự kiện khi đổi slide
    const ws = new WebSocket(wsUrl);
    const events: string[] = [];
    await new Promise<void>((resolve, reject) => {
      ws.on('open', () => ws.send(JSON.stringify({ type: 'auth', role: 'participant', token: tok })));
      ws.on('message', (m) => {
        const msg = JSON.parse(String(m));
        if (msg.type === 'ready') resolve();
        else events.push(msg.kind);
      });
      ws.on('error', reject);
    });
    const go = await t.api.post(`/api/live/sessions/${id}/slide`).set(auth(teacher.accessToken)).send({ index: 2 });
    expect(go.body).toEqual({ ok: true, currentSlide: 2, maxSlide: 2 });
    const end = Date.now() + 3000;
    while (!events.includes('state') && Date.now() < end) await new Promise((x) => setTimeout(x, 20));
    expect(events).toContain('state');
    ws.close();

    const s2 = await t.api.get('/api/play/state').set('X-Participant-Token', tok);
    expect(s2.body.slides.current).toBe(2);
    const shown = JSON.stringify(s2.body.slides.slide);
    expect(shown).toContain('Đỉnh của');
    expect(s2.body.slides.slide.layout).toBe('content');
    expect(shown).not.toMatch(/answerIndex|Đáp án|Đỉnh O/);
    // Xem lại slide đã chiếu
    const back = await t.api.get('/api/play/slide/1').set('X-Participant-Token', tok);
    expect(back.status).toBe(200);
    expect(back.body.slide).toMatchObject({ layout: 'image', imageId: 'lib-123' });
    // Quay lại slide trước không làm giảm phạm vi đã chiếu
    await t.api.post(`/api/live/sessions/${id}/slide`).set(auth(teacher.accessToken)).send({ index: 0 });
    expect((await t.api.get('/api/play/slide/2').set('X-Participant-Token', tok)).status).toBe(200);
    expect((await t.api.post(`/api/live/sessions/${id}/slide`).set(auth(teacher.accessToken)).send({ index: 6 })).status).toBe(400);
    expect((await t.api.post(`/api/live/sessions/${id}/slide`).set(auth(other.accessToken)).send({ index: 1 })).status).toBe(404);
  });

  it('ảnh slide: chỉ giáo viên tải lên, kiểm tra định dạng; học sinh trong phiên mới tải được', async () => {
    const r = await t.api.post('/api/live/sessions').set(auth(teacher.accessToken)).send({ title: 'Ảnh', mode: 'open', deck: { theme: 'navy', slides: deck() }, questions: [] });
    expect(r.status).toBe(201);
    const id = r.body.id;
    const put = (key: string, mime: string, data: Buffer, who = teacher) =>
      t.api.put(`/api/live/sessions/${id}/assets/${key}`).set(auth(who.accessToken)).send({ mime, data: data.toString('base64') });
    expect((await put('lib-123', 'image/png', PNG)).status).toBe(200);
    expect((await put('lib-123', 'image/jpeg', PNG)).body.error.code).toBe('asset_type');
    expect((await put('bad key', 'image/png', PNG)).status).toBe(400);
    expect((await put('x', 'image/png', PNG, other)).status).toBe(404);

    const tok = await play(r.body.joinCode, 'Bình');
    const got = await t.api.get('/api/play/asset/lib-123').set('X-Participant-Token', tok).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(got.status).toBe(200);
    expect(got.headers['content-type']).toBe('image/png');
    expect(Buffer.compare(got.body as Buffer, PNG)).toBe(0);
    expect((await t.api.get('/api/play/asset/lib-123')).status).toBe(401);
    // Học sinh phiên khác không tải được ảnh của phiên này
    const r2 = await t.api.post('/api/live/sessions').set(auth(other.accessToken)).send({ title: 'Khác', mode: 'open', deck: { theme: 'light', slides: deck() }, questions: [] });
    const tok2 = await play(r2.body.joinCode, 'Cường');
    expect((await t.api.get('/api/play/asset/lib-123').set('X-Participant-Token', tok2)).status).toBe(404);
  });

  it('bình chọn, đám mây từ, trả lời mở: không tính điểm; thống kê; giáo viên ẩn câu trả lời', async () => {
    const slides = deck();
    const r = await t.api.post('/api/live/sessions').set(auth(teacher.accessToken)).send({
      title: 'Khảo sát', mode: 'open', deck: { theme: 'light', slides },
      questions: [2, 3, 4, 5].map((i) => ({ question: slides[i]!.activity, slideIndex: i })),
    });
    const id = r.body.id;
    const [qMcq, qWc, qPoll, qOpen] = r.body.questions.map((q: { id: string }) => q.id);
    const toks = await Promise.all(['Dũng', 'Em', 'Giang'].map((n) => play(r.body.joinCode, n)));
    const ans = (tok: string, questionId: string, answer: unknown) => t.api.post('/api/play/answer').set('X-Participant-Token', tok).send({ questionId, answer });

    await t.api.post(`/api/live/sessions/${id}/questions/${qWc}/open`).set(auth(teacher.accessToken));
    const st = await t.api.get('/api/play/state').set('X-Participant-Token', toks[0]!);
    expect(st.body.question).toMatchObject({ kind: 'survey', slideIndex: 3, content: { type: 'word_cloud', maxWords: 2 } });
    expect((await ans(toks[0]!, qWc, { type: 'word_cloud', words: ['Đối xứng', 'cong'] })).status).toBe(200);
    expect((await ans(toks[1]!, qWc, { type: 'word_cloud', words: ['đối xứng'] })).status).toBe(200);
    expect((await ans(toks[2]!, qWc, { type: 'word_cloud', words: ['a', 'b', 'c'] })).status).toBe(400);
    expect((await ans(toks[2]!, qWc, { type: 'word_cloud', words: ['Cong!'] })).status).toBe(200);
    let d = (await t.api.get(`/api/live/sessions/${id}`).set(auth(teacher.accessToken))).body;
    const wq = d.questions.find((q: { id: string }) => q.id === qWc);
    expect(wq.stats.words).toEqual([{ word: 'cong', count: 2 }, { word: 'Đối xứng', count: 2 }]);
    expect(wq.stats.avgScore).toBeNull();

    // Ẩn một câu trả lời không phù hợp
    const resp = (await t.api.get(`/api/live/sessions/${id}/questions/${qWc}/responses`).set(auth(teacher.accessToken))).body.responses;
    const victim = resp.find((x: { displayName: string }) => x.displayName === 'Giang');
    expect((await t.api.delete(`/api/live/sessions/${id}/responses/${victim.id}`).set(auth(teacher.accessToken))).status).toBe(200);
    expect((await t.api.delete(`/api/live/sessions/${id}/responses/${victim.id}`).set(auth(other.accessToken))).status).toBe(404);
    d = (await t.api.get(`/api/live/sessions/${id}`).set(auth(teacher.accessToken))).body;
    expect(d.questions.find((q: { id: string }) => q.id === qWc).stats.words).toEqual([{ word: 'Đối xứng', count: 2 }, { word: 'cong', count: 1 }]);

    await t.api.post(`/api/live/sessions/${id}/questions/${qPoll}/open`).set(auth(teacher.accessToken));
    await ans(toks[0]!, qPoll, { type: 'poll', choice: 0 });
    await ans(toks[1]!, qPoll, { type: 'poll', choice: 2 });
    expect((await ans(toks[2]!, qPoll, { type: 'poll', choice: 5 })).status).toBe(400);
    await t.api.post(`/api/live/sessions/${id}/questions/${qOpen}/open`).set(auth(teacher.accessToken));
    expect((await ans(toks[0]!, qOpen, { type: 'open_text', text: 'Vì sao a > 0 thì quay lên?' })).status).toBe(200);
    await t.api.post(`/api/live/sessions/${id}/questions/${qMcq}/open`).set(auth(teacher.accessToken));
    await ans(toks[0]!, qMcq, { type: 'mcq', choice: 0 });
    await ans(toks[1]!, qMcq, { type: 'mcq', choice: 1 });
    await t.api.post(`/api/live/sessions/${id}/questions/${qMcq}/reveal`).set(auth(teacher.accessToken));

    d = (await t.api.get(`/api/live/sessions/${id}`).set(auth(teacher.accessToken))).body;
    expect(d.questions.find((q: { id: string }) => q.id === qPoll).stats.distribution).toEqual([1, 0, 1]);
    const an = d.participants.find((p: { displayName: string }) => p.displayName === 'Dũng');
    // Khảo sát không cộng điểm: tối đa chỉ tính câu trắc nghiệm
    expect(an).toMatchObject({ score: 0.25, maxScore: 0.25, answered: 4 });

    await t.api.post(`/api/live/sessions/${id}/end`).set(auth(teacher.accessToken));
    const fin = await t.api.get('/api/play/state').set('X-Participant-Token', toks[0]!);
    expect(fin.body.summary).toMatchObject({ score: 0.25, maxScore: 0.25, answered: 1, questions: 1 });
    const csv = await t.api.get(`/api/live/sessions/${id}/export.csv`).set(auth(teacher.accessToken));
    expect(csv.text).toContain('Câu 1 (0.25đ)');
    expect(csv.text).not.toContain('Câu 2 (0đ)');
    const stats = await t.api.get('/api/stats/overview').set(auth(teacher.accessToken));
    expect(stats.status).toBe(200);
    expect(stats.body.types.map((x: { type: string }) => x.type)).not.toContain('poll');
  });

  it('phiên không gắn bài trình chiếu vẫn như cũ; từ chối hoạt động gắn slide không tồn tại', async () => {
    const r = await t.api.post('/api/live/sessions').set(auth(teacher.accessToken)).send({
      title: 'Không slide', mode: 'open', questions: [{ question: { type: 'poll', stem: 'Chọn', options: ['A', 'B'] } }],
    });
    expect(r.status).toBe(201);
    expect(r.body.slideCount).toBe(0);
    expect((await t.api.post(`/api/live/sessions/${r.body.id}/slide`).set(auth(teacher.accessToken)).send({ index: 0 })).body.error.code).toBe('no_slides');
    const tok = await play(r.body.joinCode, 'Hà');
    expect((await t.api.get('/api/play/state').set('X-Participant-Token', tok)).body.slides).toBeNull();
    const bad = await t.api.post('/api/live/sessions').set(auth(teacher.accessToken)).send({
      title: 'Sai', mode: 'open', deck: { theme: 'light', slides: deck() }, questions: [{ question: { type: 'poll', stem: 'X', options: ['A', 'B'] }, slideIndex: 9 }],
    });
    expect(bad.status).toBe(400);
    const empty = await t.api.post('/api/live/sessions').set(auth(teacher.accessToken)).send({ title: 'Rỗng', mode: 'open', questions: [] });
    expect(empty.status).toBe(400);
  });
});
