/**
 * Tạo tài khoản Super Admin DUY NHẤT. Chỉ chạy trên máy chủ bởi chủ sở hữu.
 * Không có API nào cho phép tạo/nâng quyền Super Admin.
 *
 *   SUPER_ADMIN_EMAIL=... SUPER_ADMIN_PASSWORD=... SUPER_ADMIN_NAME=... pnpm db:seed
 *   Thêm --reset-password để đặt lại mật khẩu cho Super Admin hiện có.
 */
import { createPool, migrate, withTransaction } from '@edu/database';
import { emailSchema, passwordSchema } from '@edu/shared';
import { hashPassword } from '../lib/password.js';

async function main() {
  const url = process.env.DATABASE_URL;
  const email = emailSchema.safeParse(process.env.SUPER_ADMIN_EMAIL);
  const password = passwordSchema.safeParse(process.env.SUPER_ADMIN_PASSWORD);
  const name = process.env.SUPER_ADMIN_NAME?.trim() || 'Chủ sở hữu';
  if (!url) throw new Error('Thiếu DATABASE_URL');
  if (!email.success) throw new Error('SUPER_ADMIN_EMAIL không hợp lệ');
  if (!password.success) throw new Error(`SUPER_ADMIN_PASSWORD không hợp lệ: ${password.error.issues[0]?.message}`);
  const reset = process.argv.includes('--reset-password');

  const db = createPool(url, 1);
  try {
    await migrate(db);
    const existing = await db.query<{ id: string; email: string }>("SELECT id, email FROM users WHERE role = 'super_admin'");
    const hash = await hashPassword(password.data);
    if (existing.rows[0]) {
      if (!reset) {
        console.log(`Super Admin đã tồn tại (${existing.rows[0].email}). Dùng --reset-password để đặt lại mật khẩu.`);
        return;
      }
      await db.query("UPDATE users SET password_hash = $1, status = 'active', updated_at = now() WHERE id = $2", [hash, existing.rows[0].id]);
      await db.query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [existing.rows[0].id]);
      await db.query("INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, detail) VALUES ($1::uuid, 'super_admin.reset_password', 'user', $1::text, '{\"via\":\"cli\"}')", [existing.rows[0].id]);
      console.log('Đã đặt lại mật khẩu Super Admin.');
      return;
    }
    await withTransaction(db, async (c) => {
      const ins = await c.query<{ id: string }>(
        "INSERT INTO users (email, password_hash, full_name, role) VALUES ($1,$2,$3,'super_admin') RETURNING id",
        [email.data, hash, name],
      );
      await c.query(
        "INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, detail) VALUES ($1::uuid, 'super_admin.create', 'user', $1::text, '{\"via\":\"cli\"}')",
        [ins.rows[0]!.id],
      );
    });
    console.log(`Đã tạo Super Admin: ${email.data}`);
  } finally {
    await db.end();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
