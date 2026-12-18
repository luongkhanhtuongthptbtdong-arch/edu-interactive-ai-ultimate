/**
 * Kiểm thử tải lớp học trực tiếp trên máy chủ THẬT (REST + WebSocket), giả lập N học sinh đồng thời.
 *
 *   node tests/load/live-load.mjs [--students 60] [--questions 8] [--server http://localhost:8787]
 *
 * Kịch bản (giống một tiết học): giáo viên tạo phiên → N học sinh vào lớp cùng lúc (mỗi em 1 WebSocket) →
 * giáo viên lần lượt mở từng câu → mỗi học sinh nhận thông báo qua WebSocket, tải đề (/api/play/state), suy nghĩ
 * 0,3–2 s rồi nộp → giáo viên ngừng nhận, công bố đáp án → câu tiếp theo. Giáo viên tải lại bảng điều khiển như
 * ứng dụng Desktop (gộp sự kiện, ≤ 2 lần/giây).
 * Đo: thời gian vào lớp, độ trễ thông báo WebSocket, độ trễ nộp bài (p50/p95/p99/max), lỗi, bộ nhớ máy chủ;
 * đối chiếu số bài làm và điểm trong báo cáo của giáo viên với số liệu mong đợi.
 * Giới hạn: tất cả học sinh giả lập chạy từ một máy/IP (khác lớp học thật dùng nhiều thiết bị qua NAT).
 */
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const SERVER = arg('server', process.env.EDU_SERVER_URL ?? 'http://localhost:8787');
const N = Number(arg('students', '60'));
const Q = Number(arg('questions', '8'));
const ADMIN = { email: process.env.E2E_ADMIN_EMAIL ?? 'owner@edu.local', password: process.env.E2E_ADMIN_PASSWORD ?? 'OwnerPass2026' };
const WS_URL = SERVER.replace(/^http/, 'ws') + '/ws/live';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const lat = { join: [], notify: [], state: [], answer: [], teacher: [] };
let requests = 0;

async function http(method, path, body, headers = {}, bucket) {
  const t0 = performance.now();
  requests++;
  const r = await fetch(SERVER + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  if (bucket) lat[bucket].push(performance.now() - t0);
  if (!r.ok) {
    errors.push(`${method} ${path} → ${r.status} ${text.slice(0, 120)}`);
    return null;
  }
  return text ? JSON.parse(text) : null;
}

function serverRss() {
  try {
    const pid = process.env.LOAD_SERVER_PID || execFileSync('pgrep', ['-f', 'node --env-file=.env dist/index.js'], { encoding: 'utf8' }).trim().split('\n')[0];
    const kb = Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, 'utf8'))[1]);
    return Math.round(kb / 1024);
  } catch {
    return null;
  }
}

const pct = (a, p) => {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const fmt = (a) => (a.length ? `n=${a.length} p50=${pct(a, 50).toFixed(0)}ms p95=${pct(a, 95).toFixed(0)}ms p99=${pct(a, 99).toFixed(0)}ms max=${Math.max(...a).toFixed(0)}ms` : 'n=0');

// ---- Chuẩn bị giáo viên + phiên ----
let reg;
if (process.env.LOAD_TEACHER_EMAIL) {
  // Lớp học trên máy này (tests/load/local-load.mjs): tài khoản giáo viên của máy, không có Super Admin/mã bản quyền.
  reg = await http('POST', '/api/auth/login', { email: process.env.LOAD_TEACHER_EMAIL, password: process.env.LOAD_TEACHER_PASSWORD });
  if (!reg) throw new Error('Không đăng nhập được giáo viên: ' + errors.join('; '));
} else {
  const admin = await http('POST', '/api/auth/login', ADMIN);
  if (!admin) throw new Error('Không đăng nhập được Super Admin: ' + errors.join('; '));
  const A = { authorization: `Bearer ${admin.accessToken}` };
  const lic = await http('POST', '/api/admin/licenses', { plan: 'standard', durationDays: 30, maxDevices: 1, note: 'load test' }, A);
  const tEmail = `gv.load.${Date.now()}@edu.local`;
  reg = await http('POST', '/api/auth/register', { email: tEmail, password: 'GiaoVien2026', fullName: 'Giáo viên kiểm thử tải' });
  await http('POST', '/api/licenses/activate', { licenseKey: lic.created[0].key, device: { fingerprint: 'f'.repeat(64), name: 'LOAD', platform: 'linux', appVersion: '0.1.0' } }, { authorization: `Bearer ${reg.accessToken}` });
}
const T = { authorization: `Bearer ${reg.accessToken}` };

// Câu hỏi: xen kẽ trắc nghiệm (đáp án B) và trả lời ngắn (đáp án "12").
const questions = Array.from({ length: Q }, (_, i) =>
  i % 2 === 0
    ? { question: { type: 'mcq', level: 'nhan_biet', stem: `Câu ${i + 1}: $${i} + 1 = ?$`, options: [`$${i}$`, `$${i + 1}$`, `$${i + 2}$`, `$${i + 3}$`], answerIndex: 1, explanation: '' } }
    : { question: { type: 'short_answer', level: 'thong_hieu', stem: `Câu ${i + 1}: $3 \\cdot 4 = ?$`, answer: '12', explanation: '' } },
);
const sess = await http('POST', '/api/live/sessions', { title: `Kiểm thử tải ${N} học sinh`, mode: 'open', questions }, T);
const detail0 = await http('GET', `/api/live/sessions/${sess.id}`, undefined, T);
const qids = detail0.questions.map((q) => q.id);
const rssStart = serverRss();
console.log(`Máy chủ ${SERVER} · ${N} học sinh · ${Q} câu · RSS máy chủ lúc đầu: ${rssStart ?? '?'} MB`);

// ---- Giáo viên: WebSocket + tải lại gộp như Desktop ----
let teacherEvents = 0;
let reloadTimer = null;
let lastDetail = null;
const teacherReload = () => {
  if (reloadTimer) return;
  reloadTimer = setTimeout(async () => {
    reloadTimer = null;
    lastDetail = (await http('GET', `/api/live/sessions/${sess.id}`, undefined, T, 'teacher')) ?? lastDetail;
  }, 500);
};
const tws = new WebSocket(WS_URL);
await new Promise((res, rej) => {
  tws.onopen = () => tws.send(JSON.stringify({ type: 'auth', role: 'teacher', accessToken: reg.accessToken, sessionId: sess.id }));
  tws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.type === 'ready') res();
    else {
      teacherEvents++;
      teacherReload();
    }
  };
  tws.onerror = () => rej(new Error('WebSocket giáo viên lỗi'));
});

// ---- Học sinh ----
let openedAt = 0;
let expectedCorrect = 0;
const answeredBy = new Map(); // qid -> Set(participant)

class Student {
  constructor(i) {
    this.i = i;
    this.correctRate = 0.4 + (i % 6) * 0.1; // 40%..90% trả lời đúng
  }
  async join() {
    const j = await http('POST', '/api/play/join', { code: sess.joinCode, name: `Học sinh ${String(this.i + 1).padStart(2, '0')}` }, {}, 'join');
    if (!j) return false;
    this.token = j.token;
    this.ws = new WebSocket(WS_URL);
    await new Promise((res) => {
      this.ws.onopen = () => this.ws.send(JSON.stringify({ type: 'auth', role: 'participant', token: this.token }));
      this.ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.type === 'ready') res();
        else if (m.kind === 'state') this.onState();
      };
      this.ws.onclose = (e) => e.code !== 1000 && e.code !== 1005 && errors.push(`WS học sinh ${this.i} đóng ${e.code}`);
    });
    return true;
  }
  async onState() {
    if (openedAt) lat.notify.push(performance.now() - openedAt);
    const st = await http('GET', '/api/play/state', undefined, { 'x-participant-token': this.token }, 'state');
    const q = st?.question;
    if (!q || q.status !== 'open' || q.myAnswer) return;
    if (this.busy === q.id) return;
    this.busy = q.id;
    await sleep(300 + Math.random() * 1700);
    const correct = Math.random() < this.correctRate;
    const answer = q.content.type === 'mcq' ? { type: 'mcq', choice: correct ? 1 : 0 } : { type: 'short_answer', text: correct ? '12' : '13' };
    const r = await http('POST', '/api/play/answer', { questionId: q.id, answer }, { 'x-participant-token': this.token }, 'answer');
    if (r) {
      if (correct) expectedCorrect++;
      if (!answeredBy.has(q.id)) answeredBy.set(q.id, new Set());
      answeredBy.get(q.id).add(this.i);
    }
  }
}

const students = Array.from({ length: N }, (_, i) => new Student(i));
const tJoin = performance.now();
const joined = (await Promise.all(students.map((s) => s.join()))).filter(Boolean).length;
console.log(`Vào lớp: ${joined}/${N} trong ${(performance.now() - tJoin).toFixed(0)} ms`);

for (let k = 0; k < qids.length; k++) {
  const qid = qids[k];
  openedAt = performance.now();
  await http('POST', `/api/live/sessions/${sess.id}/questions/${qid}/open`, undefined, T, 'teacher');
  // Chờ đủ bài hoặc tối đa 15 s.
  const deadline = Date.now() + 15000;
  while ((answeredBy.get(qid)?.size ?? 0) < joined && Date.now() < deadline) await sleep(100);
  openedAt = 0;
  await http('POST', `/api/live/sessions/${sess.id}/questions/${qid}/close`, undefined, T, 'teacher');
  await http('POST', `/api/live/sessions/${sess.id}/questions/${qid}/reveal`, undefined, T, 'teacher');
  process.stdout.write(`Câu ${k + 1}: ${answeredBy.get(qid)?.size ?? 0}/${joined} bài · `);
}
console.log();
await sleep(1500);
const rssEnd = serverRss();

// ---- Đối chiếu với báo cáo của giáo viên ----
const final = await http('GET', `/api/live/sessions/${sess.id}`, undefined, T);
const totalAnswered = final.questions.reduce((s, q) => s + q.stats.answered, 0);
const totalCorrect = final.questions.reduce((s, q) => s + q.stats.correct, 0);
const sent = [...answeredBy.values()].reduce((s, v) => s + v.size, 0);
const online = final.participants.filter((p) => p.online).length;

for (const s of students) s.ws?.close(1000);
tws.close(1000);
await http('POST', `/api/live/sessions/${sess.id}/end`, undefined, T);

console.log('\n=== KẾT QUẢ ===');
console.log(`Vào lớp           ${fmt(lat.join)}`);
console.log(`Thông báo WS      ${fmt(lat.notify)}   (từ lúc giáo viên mở câu tới lúc học sinh nhận)`);
console.log(`Tải đề (state)    ${fmt(lat.state)}`);
console.log(`Nộp bài (answer)  ${fmt(lat.answer)}`);
console.log(`Giáo viên (REST)  ${fmt(lat.teacher)}   · sự kiện WS giáo viên nhận: ${teacherEvents}`);
console.log(`Yêu cầu HTTP: ${requests} · lỗi: ${errors.length}`);
console.log(`Bộ nhớ máy chủ (RSS): ${rssStart ?? '?'} → ${rssEnd ?? '?'} MB`);
console.log(`Đối chiếu: đã nộp ${sent} = máy chủ ghi ${totalAnswered}; đúng mong đợi ${expectedCorrect} = máy chủ chấm ${totalCorrect}; trực tuyến lúc cuối ${online}/${joined}`);
if (errors.length) console.log('Lỗi đầu tiên:', errors.slice(0, 5));

const ok =
  joined === N && errors.length === 0 && sent === N * Q && totalAnswered === sent && totalCorrect === expectedCorrect && online === joined && pct(lat.answer, 95) < 1000 && pct(lat.notify, 95) < 1000;
console.log(ok ? `\nĐẠT: ${N} học sinh × ${Q} câu, không lỗi, số liệu khớp, p95 < 1 s` : '\nKHÔNG ĐẠT');
process.exit(ok ? 0 : 1);
