import type { PublicUser } from '@edu/shared';

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  school: string | null;
  role: 'super_admin' | 'teacher';
  status: 'active' | 'disabled';
  created_at: Date;
  last_login_at: Date | null;
}

export const toPublicUser = (u: UserRow): PublicUser => ({
  id: u.id,
  email: u.email,
  fullName: u.full_name,
  school: u.school,
  role: u.role,
  status: u.status,
  createdAt: u.created_at.toISOString(),
});
