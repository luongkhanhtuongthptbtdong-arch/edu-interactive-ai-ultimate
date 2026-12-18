import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setup } from './helpers.js';

/** Giới hạn tốc độ khi nhiều giáo viên/lớp dùng chung một IP NAT (phát hiện từ kiểm thử tải Giai đoạn 7). */
describe('rate limits behind a shared school IP', () => {
  let t: Awaited<ReturnType<typeof setup>>;
  let joinCode = '';
  beforeAll(async () => {
    t = await setup({ RATE_LIMIT_PER_MIN: '40', LIVE_JOIN_LIMIT_PER_IP: '100000' });
    const teacher = await t.newTeacher();
    const auth = { authorization: `Bearer ${teacher.accessToken}` };
    const lic = await t.api
      .post('/api/admin/licenses')
      .set('authorization', `Bearer ${t.admin.accessToken}`)
      .send({ plan: 'standard', durationDays: 30, maxDevices: 1 });
    if (lic.status !== 201) throw new Error('license');
    const act = await t.api
      .post('/api/licenses/activate')
      .set(auth)
      .send({ licenseKey: lic.body.created[0].key, device: { fingerprint: 'e'.repeat(64), name: 'PC', platform: 'win32', appVersion: '0.1.0' } });
    if (act.status !== 200) throw new Error('activate');
    const s = await t.api
      .post('/api/live/sessions')
      .set(auth)
      .send({ title: 'Lớp', mode: 'open', questions: [{ question: { type: 'short_answer', level: 'nhan_biet', stem: '1+1=?', answer: '2', explanation: '' } }] });
    if (s.status !== 201) throw new Error('session');
    joinCode = s.body.joinCode;
  });
  afterAll(async () => {
    await t.db.end();
  });

  it('counts requests with a valid access token per account, not per IP', async () => {
    const a = await t.newTeacher();
    const b = await t.newTeacher();
    for (let i = 0; i < 30; i++) expect((await t.api.get('/api/auth/me').set('authorization', `Bearer ${a.accessToken}`)).status).toBe(200);
    // Giáo viên B cùng IP vẫn còn nguyên hạn mức của mình.
    for (let i = 0; i < 30; i++) expect((await t.api.get('/api/auth/me').set('authorization', `Bearer ${b.accessToken}`)).status).toBe(200);
    // A vượt 40 lượt/phút thì bị chặn.
    const codes: number[] = [];
    for (let i = 0; i < 15; i++) codes.push((await t.api.get('/api/auth/me').set('authorization', `Bearer ${a.accessToken}`)).status);
    expect(codes).toContain(429);
  });

  it('forged or random bearer tokens are counted by IP and cannot bypass the limit', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 45; i++) codes.push((await t.api.get('/api/auth/me').set('authorization', `Bearer forged.${i}.token`)).status);
    expect(codes.slice(0, 5).every((c) => c === 401)).toBe(true);
    expect(codes).toContain(429);
  });

  it('student play routes are not counted against the general per-IP limit', async () => {
    // Hạn mức IP chung (40) đã cạn ở bài trên; học sinh cùng IP vẫn vào lớp được nhờ bộ giới hạn riêng.
    for (let i = 0; i < 50; i++) {
      const j = await t.api.post('/api/play/join').send({ code: joinCode, name: `HS ${i}` });
      expect(j.status).toBe(201);
    }
  });
});
