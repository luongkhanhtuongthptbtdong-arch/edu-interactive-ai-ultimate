import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { Question } from '@edu/ai-engine';
import { device, setup } from './helpers.js';
import { attachLiveHub } from '../src/live/ws-hub.js';
import { runRetention } from '../src/live/retention.js';
import { csvCell } from '../src/routes/live.js';
import { parseNameList } from '../src/routes/classes.js';

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
type T = Awaited<ReturnType<typeof setup>>;

const QUESTIONS: Question[] = [
  { type: 'mcq', level: 'nhan_biet', stem: 'Số nào là số nguyên tố?', explanation: '2 chỉ có hai ước', options: ['1', '2', '4', '9'], answerIndex: 1 },
  {
    type: 'true_false', level: 'thong_hieu', stem: 'Cho hàm số $y = x^2$.', explanation: '',
    statements: [{ text: 'Đồng biến trên $(0;+\\infty)$', correct: true }, { text: 'Có cực đại', correct: false }, { text: 'Đồ thị qua gốc tọa độ', correct: true }, { text: 'Là hàm lẻ', correct: false }],
  },
  { type: 'short_answer', level: 'van_dung', stem: 'Tính $3:2$.', explanation: '', answer: '1,5' },
  { type: 'essay', level: 'van_dung_cao', stem: 'Chứng minh $\\sqrt 2$ vô tỉ.', explanation: '', rubric: [{ criterion: 'Giả sử phản chứng', points: 0.5 }, { criterion: 'Kết luận', points: 0.5 }], sampleAnswer: 'Phản chứng.' },
  { type: 'matching', level: 'thong_hieu', stem: 'Ghép kí hiệu với tên.', explanation: '', pairs: [{ left: 'Na', right: 'Natri' }, { left: 'K', right: 'Kali' }, { left: 'Ca', right: 'Canxi' }] },
];

let t: T;
let teacher: { accessToken: string };
let other: { accessToken: string };
let server: http.Server;
let hub: ReturnType<typeof attachLiveHub>;
let wsUrl: string;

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

/** Kết nối WS, xác thực, gom các sự kiện nhận được. */
async function connect(authMsg: object) {
  const ws = new WebSocket(wsUrl);
  const events: { kind: string }[] = [];
  let closeCode = 0;
  await new Promise<void>((resolve, reject) => {
    ws.on('open', () => ws.send(JSON.stringify(authMsg)));
    ws.on('message', (m) => {
      const msg = JSON.parse(String(m));
      if (msg.type === 'ready') resolve();
      else events.push(msg);
    });
    ws.on('close', (c) => {
      closeCode = c;
      reject(new Error(`closed ${c}`));
    });
    ws.on('error', reject);
  });
  return { ws, events, closeCode: () => closeCode };
}
const waitFor = async (fn: () => boolean, ms = 3000) => {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 20));
  }
};

describe('lớp học & học sinh', () => {
  it('tách danh sách dán từ Excel và chặn CSV injection', () => {
    expect(parseNameList(['1. Nguyễn Văn An\n2\tTrần Thị Bình\t10A1\n\n  Lê   Minh  '])).toEqual(['Nguyễn Văn An', 'Trần Thị Bình', 'Lê Minh']);
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell('-0.5')).toBe('"-0.5"');
  });

  it('CRUD lớp, nhập học sinh hàng loạt với mã riêng; giáo viên khác không truy cập được', async () => {
    const c = await t.api.post('/api/classes').set(auth(teacher.accessToken)).send({ name: '10A1', grade: 10, subject: 'Toán', schoolYear: '2025-2026' });
    expect(c.status).toBe(201);
    const bulk = await t.api.post(`/api/classes/${c.body.id}/students/bulk`).set(auth(teacher.accessToken)).send({ names: ['1. Nguyễn Văn An\n2. Trần Thị Bình\n3. Lê Minh'] });
    expect(bulk.status).toBe(201);
    expect(bulk.body.students).toHaveLength(3);
    const codes = bulk.body.students.map((s: { studentCode: string }) => s.studentCode);
    expect(new Set(codes).size).toBe(3);
    for (const code of codes) expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    const list = await t.api.get('/api/classes').set(auth(teacher.accessToken));
    expect(list.body.classes[0]).toMatchObject({ name: '10A1', studentCount: 3 });
    expect((await t.api.get(`/api/classes/${c.body.id}/students`).set(auth(other.accessToken))).status).toBe(404);
    const regen = await t.api.patch(`/api/classes/${c.body.id}/students/${bulk.body.students[0].id}`).set(auth(teacher.accessToken)).send({ regenerateCode: true });
    expect(regen.body.studentCode).not.toBe(codes[0]);
    const xss = await t.api.post(`/api/classes/${c.body.id}/students`).set(auth(teacher.accessToken)).send({ fullName: '<script>' });
    expect(xss.status).toBe(400);
    const arch = await t.api.patch(`/api/classes/${c.body.id}`).set(auth(teacher.accessToken)).send({ archived: true });
    expect(arch.body.archived).toBe(true);
  });

  it('cần bản quyền còn hiệu lực', async () => {
    const tc = await t.newTeacher();
    const r = await t.api.get('/api/classes').set(auth(tc.accessToken));
    expect(r.body.error.code).toBe('license_required');
  });
});

describe('lớp học trực tiếp', () => {
  let classId: string;
  let students: { id: string; fullName: string; studentCode: string }[];
  let sessionId: string;
  let code: string;
  let qids: string[];

  it('từ chối câu hỏi không nhất quán', async () => {
    const bad = { ...QUESTIONS[0]!, options: ['1', '2', '2', '9'] };
    const r = await t.api.post('/api/live/sessions').set(auth(teacher.accessToken)).send({ title: 'x', mode: 'open', questions: [{ question: bad }] });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('inconsistent_questions');
  });

  it('tạo phiên theo danh sách lớp', async () => {
    const c = await t.api.post('/api/classes').set(auth(teacher.accessToken)).send({ name: '11B2' });
    classId = c.body.id;
    students = (await t.api.post(`/api/classes/${classId}/students/bulk`).set(auth(teacher.accessToken)).send({ names: ['Phạm An', 'Đỗ Bình'] })).body.students;
    const r = await t.api.post('/api/live/sessions').set(auth(teacher.accessToken)).send({
      title: 'Ôn tập chương 1', classId, mode: 'roster', questions: QUESTIONS.map((question) => ({ question })),
    });
    expect(r.status).toBe(201);
    expect(r.body.joinCode).toMatch(/^\d{6}$/);
    expect(r.body.joinUrl).toContain(`/join/?code=${r.body.joinCode}`);
    expect(r.body.questions.map((q: { points: number }) => q.points)).toEqual([0.25, 1, 0.5, 1, 1]);
    sessionId = r.body.id;
    code = r.body.joinCode;
    qids = r.body.questions.map((q: { id: string }) => q.id);
    expect((await t.api.get(`/api/live/sessions/${sessionId}`).set(auth(other.accessToken))).status).toBe(404);
  });

  let tokA: string;
  let tokB: string;
  it('học sinh vào lớp bằng mã học sinh, không lộ danh sách', async () => {
    const info = await t.api.get(`/api/play/session/${code}`);
    expect(info.body).toEqual({ title: 'Ôn tập chương 1', mode: 'roster', className: '11B2' });
    expect(JSON.stringify(info.body)).not.toContain('Phạm');
    const wrong = await t.api.post('/api/play/join').send({ code, studentCode: 'ZZZZZZ' });
    expect(wrong.body.error.code).toBe('invalid_student_code');
    const a = await t.api.post('/api/play/join').send({ code, studentCode: students[0]!.studentCode.toLowerCase() });
    expect(a.status).toBe(201);
    expect(a.body.displayName).toBe('Phạm An');
    tokA = a.body.token;
    tokB = (await t.api.post('/api/play/join').send({ code, studentCode: students[1]!.studentCode })).body.token;
    // Vào lại từ thiết bị khác => token cũ hết hiệu lực
    const again = await t.api.post('/api/play/join').send({ code, studentCode: students[1]!.studentCode });
    expect((await t.api.get('/api/play/state').set('X-Participant-Token', tokB)).status).toBe(401);
    tokB = again.body.token;
    const st = await t.api.get('/api/play/state').set('X-Participant-Token', tokA);
    expect(st.body).toMatchObject({ session: { status: 'open' }, me: { displayName: 'Phạm An' }, total: 5, question: null });
  });

  it('WebSocket: giáo viên nhận sự kiện, học sinh nhận câu hỏi; không lộ đáp án trước khi công bố', async () => {
    await expect(connect({ type: 'auth', role: 'teacher', accessToken: other.accessToken, sessionId })).rejects.toThrow(/4003/);
    await expect(connect({ type: 'auth', role: 'participant', token: 'x'.repeat(43) })).rejects.toThrow(/4001/);
    const tw = await connect({ type: 'auth', role: 'teacher', accessToken: teacher.accessToken, sessionId });
    const sa = await connect({ type: 'auth', role: 'participant', token: tokA });
    await waitFor(() => tw.events.some((e) => e.kind === 'participants'));
    const det = await t.api.get(`/api/live/sessions/${sessionId}`).set(auth(teacher.accessToken));
    expect(det.body.participants.find((p: { displayName: string }) => p.displayName === 'Phạm An').online).toBe(true);

    const op = await t.api.post(`/api/live/sessions/${sessionId}/questions/${qids[0]}/open`).set(auth(teacher.accessToken));
    expect(op.status).toBe(200);
    await waitFor(() => sa.events.some((e) => e.kind === 'state'));
    const st = await t.api.get('/api/play/state').set('X-Participant-Token', tokA);
    expect(st.body.question.content).toEqual({ type: 'mcq', stem: QUESTIONS[0]!.stem, options: ['1', '2', '4', '9'] });
    expect(JSON.stringify(st.body)).not.toMatch(/answerIndex|explanation|hai ước/);

    tw.events.length = 0;
    const ans = await t.api.post('/api/play/answer').set('X-Participant-Token', tokA).send({ questionId: qids[0], answer: { type: 'mcq', choice: 1 } });
    expect(ans.status).toBe(200);
    expect(ans.body.question.myAnswer).toEqual({ type: 'mcq', choice: 1 });
    expect(ans.body.question.result).toBeNull();
    await waitFor(() => tw.events.some((e) => e.kind === 'responses'));
    await t.api.post('/api/play/answer').set('X-Participant-Token', tokB).send({ questionId: qids[0], answer: { type: 'mcq', choice: 2 } });
    // Sai dạng / sai chỉ số / câu chưa mở
    expect((await t.api.post('/api/play/answer').set('X-Participant-Token', tokA).send({ questionId: qids[0], answer: { type: 'mcq', choice: 5 } })).body.error.code).toBe('invalid_answer');
    expect((await t.api.post('/api/play/answer').set('X-Participant-Token', tokA).send({ questionId: qids[1], answer: { type: 'true_false', values: [true, true, true, true] } })).body.error.code).toBe('question_closed');

    const rev = await t.api.post(`/api/live/sessions/${sessionId}/questions/${qids[0]}/reveal`).set(auth(teacher.accessToken));
    expect(rev.body.questions[0].stats).toMatchObject({ answered: 2, correct: 1, distribution: [0, 1, 1, 0] });
    const after = await t.api.get('/api/play/state').set('X-Participant-Token', tokA);
    expect(after.body.question.result).toMatchObject({ score: 0.25, isCorrect: true, correctAnswer: 'B. 2', explanation: '2 chỉ có hai ước' });
    expect((await t.api.post('/api/play/answer').set('X-Participant-Token', tokA).send({ questionId: qids[0], answer: { type: 'mcq', choice: 0 } })).body.error.code).toBe('question_closed');
    tw.ws.close();
    sa.ws.close();
  });

  it('chấm Đúng/Sai, trả lời ngắn, ghép đôi tự động; tự luận chờ giáo viên chấm', async () => {
    const open = (i: number) => t.api.post(`/api/live/sessions/${sessionId}/questions/${qids[i]}/open`).set(auth(teacher.accessToken));
    const answer = (tok: string, i: number, a: object) => t.api.post('/api/play/answer').set('X-Participant-Token', tok).send({ questionId: qids[i], answer: a });
    await open(1);
    await answer(tokA, 1, { type: 'true_false', values: [true, false, true, true] }); // 3/4 => 0.5
    await open(2);
    await answer(tokA, 2, { type: 'short_answer', text: '1.5' });
    // Mở câu mới tự đóng câu trước
    expect((await answer(tokB, 1, { type: 'true_false', values: [true, true, true, true] })).body.error.code).toBe('question_closed');
    await open(3);
    await answer(tokA, 3, { type: 'essay', text: 'Giả sử √2 = p/q tối giản...' });
    const d4 = await open(4);
    const order: number[] = d4.body.questions[4].rightOrder;
    const st = await t.api.get('/api/play/state').set('X-Participant-Token', tokA);
    expect(st.body.question.content.right).toEqual(order.map((i) => QUESTIONS[4]!.type === 'matching' ? QUESTIONS[4]!.pairs[i]!.right : ''));
    // map[i] = vị trí hiển thị của đáp án đúng cho mục trái i
    await answer(tokA, 4, { type: 'matching', map: [0, 1, 2].map((i) => order.indexOf(i)) });

    const det = (await t.api.get(`/api/live/sessions/${sessionId}`).set(auth(teacher.accessToken))).body;
    expect(det.questions[1].stats).toMatchObject({ answered: 1, avgScore: 0.5 });
    expect(det.questions[2].stats).toMatchObject({ correct: 1 });
    expect(det.questions[3].stats).toMatchObject({ pendingManual: 1 });
    expect(det.questions[4].stats).toMatchObject({ correct: 1 });
    const pa = det.participants.find((p: { displayName: string }) => p.displayName === 'Phạm An');
    expect(pa).toMatchObject({ answered: 5, score: 2.25, maxScore: 3.75, pendingManual: 1 });

    const resps = await t.api.get(`/api/live/sessions/${sessionId}/questions/${qids[3]}/responses`).set(auth(teacher.accessToken));
    expect(resps.body.responses[0]).toMatchObject({ displayName: 'Phạm An', score: null, gradedBy: null });
    const rid = resps.body.responses[0].id;
    expect((await t.api.put(`/api/live/sessions/${sessionId}/responses/${rid}/score`).set(auth(teacher.accessToken)).send({ score: 2 })).body.error.code).toBe('score_too_high');
    expect((await t.api.put(`/api/live/sessions/${sessionId}/responses/${rid}/score`).set(auth(other.accessToken)).send({ score: 1 })).status).toBe(404);
    expect((await t.api.put(`/api/live/sessions/${sessionId}/responses/${rid}/score`).set(auth(teacher.accessToken)).send({ score: 0.75 })).status).toBe(200);
  });

  it('kết thúc phiên: học sinh xem tổng điểm; CSV có BOM; thống kê lớp theo học sinh và mức độ', async () => {
    const end = await t.api.post(`/api/live/sessions/${sessionId}/end`).set(auth(teacher.accessToken));
    expect(end.body.status).toBe('ended');
    const st = await t.api.get('/api/play/state').set('X-Participant-Token', tokA);
    expect(st.body.summary).toEqual({ score: 3, maxScore: 3.75, answered: 5, questions: 5, pendingManual: 0 });
    expect((await t.api.get(`/api/play/session/${code}`)).status).toBe(404);

    const csv = await t.api.get(`/api/live/sessions/${sessionId}/export.csv`).set(auth(teacher.accessToken)).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks).toString('utf8')));
    });
    const text = csv.body as string;
    expect(text.startsWith('\ufeff"STT","Họ và tên","Mã HS","Câu 1 (0.25đ)"')).toBe(true);
    expect(text).toContain(`"1","Phạm An","${students[0]!.studentCode}","0.25","0.5","0.5","0.75","1","3","3.75"`);

    const s = await t.api.get(`/api/stats/classes/${classId}`).set(auth(teacher.accessToken));
    expect(s.status).toBe(200);
    const an = s.body.students.find((x: { fullName: string }) => x.fullName === 'Phạm An');
    expect(an).toMatchObject({ sessionsJoined: 1, sessionsTotal: 1, score: 3, maxScore: 3.75, percent: 80 });
    const binh = s.body.students.find((x: { fullName: string }) => x.fullName === 'Đỗ Bình');
    expect(binh).toMatchObject({ score: 0, maxScore: 3.75, answered: 1 });
    expect(s.body.levels.map((l: { level: string }) => l.level)).toEqual(['nhan_biet', 'thong_hieu', 'van_dung', 'van_dung_cao']);
    expect(s.body.levels[0]).toMatchObject({ answered: 2, correct: 1, total: 2 });
    const ov = await t.api.get('/api/stats/overview').set(auth(teacher.accessToken));
    expect(ov.body.counts).toMatchObject({ classes: 2, students: 5, sessions: 1, participants: 2, responses: 6 });
  });

  it('phiên mở tự do: trùng tên bị từ chối; mời ra khỏi phiên', async () => {
    const r = await t.api.post('/api/live/sessions').set(auth(teacher.accessToken)).send({ title: 'Khởi động', mode: 'open', questions: [{ question: QUESTIONS[0], points: 1 }] });
    const c2 = r.body.joinCode;
    const j1 = await t.api.post('/api/play/join').send({ code: c2, name: 'Minh' });
    expect(j1.status).toBe(201);
    expect((await t.api.post('/api/play/join').send({ code: c2, name: 'minh' })).body.error.code).toBe('name_taken');
    expect((await t.api.post('/api/play/join').send({ code: c2, name: '<b>x' })).status).toBe(400);
    const sw = await connect({ type: 'auth', role: 'participant', token: j1.body.token });
    let closed = 0;
    sw.ws.on('close', (c) => (closed = c));
    const kick = await t.api.delete(`/api/live/sessions/${r.body.id}/participants/${j1.body.participantId}`).set(auth(teacher.accessToken));
    expect(kick.status).toBe(200);
    await waitFor(() => closed === 4004);
    expect((await t.api.get('/api/play/state').set('X-Participant-Token', j1.body.token)).status).toBe(401);
  });

  it('xóa học sinh xóa luôn bài làm; chính sách lưu trữ tự kết thúc và xóa phiên cũ', async () => {
    await t.api.delete(`/api/classes/${classId}/students/${students[1]!.id}`).set(auth(teacher.accessToken)).expect(200);
    const det = (await t.api.get(`/api/live/sessions/${sessionId}`).set(auth(teacher.accessToken))).body;
    expect(det.participants.map((p: { displayName: string }) => p.displayName)).toEqual(['Phạm An']);

    await t.db.query("UPDATE live_sessions SET created_at = now() - interval '13 hours' WHERE status = 'open'");
    await t.db.query("UPDATE live_sessions SET ended_at = now() - interval '400 days' WHERE id = $1", [sessionId]);
    const res = await runRetention(t.ctx);
    expect(res).toEqual({ autoEnded: 1, purged: 1 });
    expect((await t.db.query('SELECT 1 FROM live_sessions WHERE id = $1', [sessionId])).rowCount).toBe(0);
    expect((await t.db.query('SELECT 1 FROM responses')).rowCount).toBe(0);
    const audit = await t.db.query("SELECT 1 FROM audit_logs WHERE action = 'retention.purge'");
    expect(audit.rowCount).toBe(1);
  });
});
