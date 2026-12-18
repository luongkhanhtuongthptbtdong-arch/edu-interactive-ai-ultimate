import { createEmbeddedDb, createPool, migrate, type Db } from '@edu/database';
import { LeaseSigner, generateSigningKeyPair } from '@edu/license';
import { createHash } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { hashPassword } from '../src/lib/password.js';
import { TokenService } from '../src/lib/tokens.js';
import { SecretBox } from '../src/lib/secret-box.js';
import { LiveBus } from '../src/live/bus.js';

export const TEST_DB = process.env.TEST_DATABASE_URL ?? 'postgres://edu:edu_dev_pw@localhost:5432/edu_interactive_test';

export async function setup(envOverrides: Record<string, string> = {}, opts: { aiFetch?: typeof fetch } = {}) {
  const kp = generateSigningKeyPair();
  const config = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: TEST_DB,
    JWT_SECRET: 'test-secret-test-secret-test-secret-123',
    LICENSE_SIGNING_PRIVATE_KEY: kp.privateKeyPem,
    RATE_LIMIT_PER_MIN: '100000',
    LIVE_JOIN_LIMIT_PER_IP: '100000',
    ...envOverrides,
  });
  // TEST_DB_DRIVER=pglite: chạy cùng bộ kiểm thử trên PostgreSQL nhúng (chế độ lớp học trên máy giáo viên).
  const db: Db = process.env.TEST_DB_DRIVER === 'pglite' ? await createEmbeddedDb() : createPool(config.DATABASE_URL, 5);
  if (process.env.TEST_DB_DRIVER !== 'pglite') await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(db, undefined, () => undefined);
  const signer = new LeaseSigner(config.licensePrivateKeyPem);
  const secretBox = new SecretBox(Buffer.alloc(32, 7).toString('base64'));
  const ctx = { config, db, tokens: new TokenService(config.JWT_SECRET, 15, 30), signer, startedAt: new Date(), secretBox, aiFetch: opts.aiFetch, live: new LiveBus() };
  const app = createApp(ctx);
  const adminPassword = 'AdminPass12345';
  await db.query("INSERT INTO users (email, password_hash, full_name, role) VALUES ('owner@edu.test', $1, 'Owner', 'super_admin')", [await hashPassword(adminPassword)]);
  const api = request(app);
  const login = async (email: string, password: string) => {
    const r = await api.post('/api/auth/login').send({ email, password });
    if (r.status !== 200) throw new Error(`login failed ${r.status} ${JSON.stringify(r.body)}`);
    return r.body as { accessToken: string; refreshToken: string; user: { id: string } };
  };
  const admin = await login('owner@edu.test', adminPassword);
  let n = 0;
  const newTeacher = async () => {
    const email = `teacher${++n}_${Date.now()}@edu.test`;
    const r = await api.post('/api/auth/register').send({ email, password: 'Teacher12345', fullName: `Giáo viên ${n}` });
    if (r.status !== 201) throw new Error(`register failed ${JSON.stringify(r.body)}`);
    return { email, password: 'Teacher12345', ...(r.body as { accessToken: string; refreshToken: string; user: { id: string } }) };
  };
  return { app, api, db, kp, signer, admin, login, newTeacher, config, ctx };
}

export const device = (seed: string, name = 'PC-' + seed) => ({
  fingerprint: createHash('sha256').update(seed).digest('hex'),
  name,
  platform: 'win32',
  appVersion: '0.1.0',
});
