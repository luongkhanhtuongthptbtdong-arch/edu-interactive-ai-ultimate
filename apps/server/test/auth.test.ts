import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setup } from './helpers.js';

let t: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  t = await setup({ LOGIN_MAX_FAILURES: '3' });
});
afterAll(async () => t.db.end());

describe('auth', () => {
  it('đăng ký, đăng nhập, /me', async () => {
    const teacher = await t.newTeacher();
    const me = await t.api.get('/api/auth/me').set('Authorization', `Bearer ${teacher.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.user.role).toBe('teacher');
    expect(me.body.user).not.toHaveProperty('password_hash');
    const again = await t.api.post('/api/auth/register').send({ email: teacher.email.toUpperCase(), password: 'Teacher12345', fullName: 'X Y' });
    expect(again.status).toBe(409);
  });

  it('mật khẩu yếu bị từ chối', async () => {
    const r = await t.api.post('/api/auth/register').send({ email: 'weak@edu.test', password: 'short', fullName: 'Weak' });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('validation_error');
  });

  it('không thể tự đăng ký role super_admin', async () => {
    const r = await t.api.post('/api/auth/register').send({ email: 'hack@edu.test', password: 'Teacher12345', fullName: 'Hack', role: 'super_admin' });
    expect(r.status).toBe(201);
    expect(r.body.user.role).toBe('teacher');
  });

  it('DB chặn Super Admin thứ hai', async () => {
    await expect(
      t.db.query("INSERT INTO users (email, password_hash, full_name, role) VALUES ('x2@edu.test','h','X','super_admin')"),
    ).rejects.toThrow(/users_single_super_admin_uq/);
  });

  it('chống brute force: khóa sau 3 lần sai', async () => {
    const teacher = await t.newTeacher();
    for (let i = 0; i < 3; i++) {
      const r = await t.api.post('/api/auth/login').send({ email: teacher.email, password: 'WrongPass123' });
      expect(r.status).toBe(401);
    }
    const locked = await t.api.post('/api/auth/login').send({ email: teacher.email, password: teacher.password });
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe('login_locked');
    const ev = await t.db.query('SELECT count(*)::int n FROM login_events WHERE email = $1 AND NOT success', [teacher.email]);
    expect(ev.rows[0].n).toBe(3);
  });

  it('refresh token xoay vòng và phát hiện tái sử dụng', async () => {
    const teacher = await t.newTeacher();
    const r1 = await t.api.post('/api/auth/refresh').send({ refreshToken: teacher.refreshToken });
    expect(r1.status).toBe(200);
    const reuse = await t.api.post('/api/auth/refresh').send({ refreshToken: teacher.refreshToken });
    expect(reuse.status).toBe(401);
    expect(reuse.body.error.code).toBe('refresh_reused');
    // Cả họ token bị thu hồi -> token mới cũng không dùng được.
    const r2 = await t.api.post('/api/auth/refresh').send({ refreshToken: r1.body.refreshToken });
    expect(r2.status).toBe(401);
  });

  it('teacher không truy cập được API quản trị', async () => {
    const teacher = await t.newTeacher();
    const r = await t.api.get('/api/admin/licenses').set('Authorization', `Bearer ${teacher.accessToken}`);
    expect(r.status).toBe(403);
    const anon = await t.api.get('/api/admin/licenses');
    expect(anon.status).toBe(401);
  });

  it('token giả mạo bị từ chối', async () => {
    const r = await t.api.get('/api/auth/me').set('Authorization', 'Bearer eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4Iiwicm9sZSI6InN1cGVyX2FkbWluIn0.');
    expect(r.status).toBe(401);
  });

  it('khóa tài khoản có hiệu lực ngay với access token hiện có', async () => {
    const teacher = await t.newTeacher();
    const d = await t.api.post(`/api/admin/users/${teacher.user.id}/status`).set('Authorization', `Bearer ${t.admin.accessToken}`).send({ status: 'disabled' });
    expect(d.status).toBe(200);
    const me = await t.api.get('/api/auth/me').set('Authorization', `Bearer ${teacher.accessToken}`);
    expect(me.status).toBe(401);
    const login = await t.api.post('/api/auth/login').send({ email: teacher.email, password: teacher.password });
    expect(login.status).toBe(403);
    const audit = await t.db.query("SELECT count(*)::int n FROM audit_logs WHERE action = 'user.disabled' AND target_id = $1", [teacher.user.id]);
    expect(audit.rows[0].n).toBe(1);
  });

  it('không khóa được Super Admin', async () => {
    const r = await t.api.post(`/api/admin/users/${t.admin.user.id}/status`).set('Authorization', `Bearer ${t.admin.accessToken}`).send({ status: 'disabled' });
    expect(r.status).toBe(403);
  });

  it('JSON hỏng trả 400, không lộ stack', async () => {
    const r = await t.api.post('/api/auth/login').set('Content-Type', 'application/json').send('{bad');
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).not.toMatch(/at .*\.ts/);
  });
});
