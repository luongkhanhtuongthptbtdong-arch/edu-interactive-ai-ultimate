import { useEffect, useState } from 'react';
import { api } from '../../lib/bridge';
import { Alert, Badge, Spinner } from '../../components/ui';
import { fmtDate } from '../../lib/format';

type Kind = 'audit' | 'login' | 'usage';
type Row = Record<string, unknown> & { id: string; created_at: string };

export function LogsAdmin() {
  const [kind, setKind] = useState<Kind>('audit');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setRows(null);
    setErr(null);
    const path = { audit: '/api/admin/audit-logs', login: '/api/admin/login-events', usage: '/api/admin/usage-events' }[kind];
    api<{ items: Row[] }>('GET', `${path}?pageSize=200`).then((r) => setRows(r.items)).catch((e: Error) => setErr(e.message));
  }, [kind]);

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        {([['audit', 'Kiểm toán quản trị'], ['login', 'Đăng nhập'], ['usage', 'Sử dụng']] as const).map(([k, l]) => (
          <button key={k} className={k === kind ? 'btn-primary' : 'btn-ghost'} onClick={() => setKind(k)}>{l}</button>
        ))}
      </div>
      {err && <Alert kind="error">{err}</Alert>}
      <div className="card overflow-x-auto p-0">
        {!rows ? <div className="p-5"><Spinner /></div> : (
          <table className="table">
            <thead>
              {kind === 'audit' && <tr><th>Thời gian</th><th>Người thực hiện</th><th>Thao tác</th><th>Đối tượng</th><th>Chi tiết</th><th>IP</th></tr>}
              {kind === 'login' && <tr><th>Thời gian</th><th>Email</th><th>Kết quả</th><th>IP</th></tr>}
              {kind === 'usage' && <tr><th>Thời gian</th><th>Email</th><th>Sự kiện</th><th>Chi tiết</th></tr>}
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap">{fmtDate(r.created_at)}</td>
                  {kind === 'audit' && <><td>{String(r.actor_email ?? '—')}</td><td className="font-mono text-xs">{String(r.action)}</td><td className="text-xs">{String(r.target_type ?? '')} {String(r.target_id ?? '').slice(0, 8)}</td><td className="max-w-sm truncate font-mono text-xs">{JSON.stringify(r.detail)}</td><td>{String(r.ip ?? '')}</td></>}
                  {kind === 'login' && <><td>{String(r.email)}</td><td>{r.success ? <Badge tone="green">Thành công</Badge> : <Badge tone="red">{String(r.reason)}</Badge>}</td><td>{String(r.ip ?? '')}</td></>}
                  {kind === 'usage' && <><td>{String(r.email ?? '—')}</td><td className="font-mono text-xs">{String(r.kind)}</td><td className="max-w-sm truncate font-mono text-xs">{JSON.stringify(r.detail)}</td></>}
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={6} className="text-slate-500">Chưa có dữ liệu.</td></tr>}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
