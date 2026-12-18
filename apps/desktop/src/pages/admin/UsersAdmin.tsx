import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/bridge';
import { Alert, Badge, Modal, Spinner } from '../../components/ui';
import { fmtDate, statusLabel } from '../../lib/format';

interface UserItem { id: string; email: string; fullName: string; school: string | null; role: string; status: string; createdAt: string; lastLoginAt: string | null; licenseCount: number }
interface LoginEv { id: string; ip: string; user_agent: string; success: boolean; reason: string | null; created_at: string }

export function UsersAdmin() {
  const [items, setItems] = useState<UserItem[] | null>(null);
  const [q, setQ] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [history, setHistory] = useState<UserItem | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ items: UserItem[] }>('GET', `/api/admin/users?pageSize=200${q ? `&q=${encodeURIComponent(q)}` : ''}`);
      setItems(r.items);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [q]);
  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (u: UserItem) => {
    const next = u.status === 'active' ? 'disabled' : 'active';
    if (next === 'disabled' && !window.confirm(`Khóa tài khoản ${u.email}? Người dùng sẽ bị đăng xuất ngay.`)) return;
    try {
      await api('POST', `/api/admin/users/${u.id}/status`, { status: next });
      await load();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <div className="space-y-3">
      <input className="input max-w-sm" placeholder="Tìm theo email, tên, trường" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm người dùng" />
      {err && <Alert kind="error">{err}</Alert>}
      <div className="card overflow-x-auto p-0">
        {!items ? <div className="p-5"><Spinner /></div> : (
          <table className="table">
            <thead><tr><th>Họ tên</th><th>Email</th><th>Trường</th><th>Vai trò</th><th>Mã BQ</th><th>Đăng nhập cuối</th><th>Trạng thái</th><th></th></tr></thead>
            <tbody>
              {items.map((u) => (
                <tr key={u.id}>
                  <td>{u.fullName}</td><td>{u.email}</td><td>{u.school ?? '—'}</td>
                  <td>{u.role === 'super_admin' ? <Badge tone="navy">Super Admin</Badge> : 'Giáo viên'}</td>
                  <td>{u.licenseCount}</td><td>{fmtDate(u.lastLoginAt)}</td>
                  <td><Badge tone={u.status === 'active' ? 'green' : 'red'}>{statusLabel[u.status]}</Badge></td>
                  <td className="whitespace-nowrap">
                    <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setHistory(u)}>Lịch sử đăng nhập</button>
                    {u.role !== 'super_admin' && <button className="btn-ghost ml-1 px-2 py-1 text-xs" onClick={() => void toggle(u)}>{u.status === 'active' ? 'Khóa' : 'Mở khóa'}</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {history && <LoginHistory user={history} onClose={() => setHistory(null)} />}
    </div>
  );
}

function LoginHistory({ user, onClose }: { user: UserItem; onClose: () => void }) {
  const [items, setItems] = useState<LoginEv[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api<{ items: LoginEv[] }>('GET', `/api/admin/login-events?userId=${user.id}&pageSize=100`).then((r) => setItems(r.items)).catch((e: Error) => setErr(e.message));
  }, [user.id]);
  return (
    <Modal title={`Lịch sử đăng nhập — ${user.email}`} onClose={onClose}>
      {err && <Alert kind="error">{err}</Alert>}
      {!items ? <Spinner /> : (
        <table className="table">
          <thead><tr><th>Thời gian</th><th>Kết quả</th><th>IP</th><th>Ứng dụng</th></tr></thead>
          <tbody>
            {items.map((e) => (
              <tr key={e.id}><td>{fmtDate(e.created_at)}</td><td>{e.success ? <Badge tone="green">Thành công</Badge> : <Badge tone="red">{e.reason}</Badge>}</td><td>{e.ip}</td><td className="max-w-xs truncate text-xs">{e.user_agent}</td></tr>
            ))}
            {items.length === 0 && <tr><td colSpan={4}>Chưa có.</td></tr>}
          </tbody>
        </table>
      )}
    </Modal>
  );
}
