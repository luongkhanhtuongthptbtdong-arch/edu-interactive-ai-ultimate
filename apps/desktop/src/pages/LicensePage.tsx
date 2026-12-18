import { useEffect, useState, type FormEvent } from 'react';
import { RefreshCw } from 'lucide-react';
import { useApp } from '../lib/app-context';
import { api, edu } from '../lib/bridge';
import { Alert, Badge, PageHeader, Spinner } from '../components/ui';
import { ServerSettings } from '../components/ServerSettings';
import { daysLeft, fmtDate, planLabel, statusLabel } from '../lib/format';
import { AdminPanel } from './admin/AdminPanel';

interface MyLicense { id: string; keyHint: string; plan: string; status: string; activatedAt: string | null; expiresAt: string | null; maxDevices: number; isExpired: boolean }

export function LicensePage() {
  const { user } = useApp();
  if (user.role === 'super_admin') {
    return (
      <div>
        <PageHeader title="Quản lý bản quyền" subtitle="Trang quản trị của chủ sở hữu (Super Admin)" />
        <AdminPanel />
      </div>
    );
  }
  return <TeacherLicense />;
}

function TeacherLicense() {
  const { license, setLicense, info, logout } = useApp();
  const [hasSession, setHasSession] = useState(true);
  const [mine, setMine] = useState<MyLicense[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState('');
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [infoState, setInfoState] = useState(info);

  const load = () => api<{ licenses: MyLicense[] }>('GET', '/api/licenses/mine').then((r) => setMine(r.licenses)).catch((e: Error) => setErr(e.message));
  useEffect(() => {
    void edu().session().then((s) => {
      setHasSession(s.hasSession);
      if (s.hasSession) void load();
    });
  }, []);

  const recheck = async () => {
    setBusy(true);
    try {
      const s = await edu().session();
      setHasSession(s.hasSession);
      if (!s.hasSession) return;
      setLicense(await edu().licenseCheckIn());
      await load();
    } finally {
      setBusy(false);
    }
  };
  const activate = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const r = await edu().activateLicense(key.trim().toUpperCase());
      if (r.ok && r.data) {
        setLicense(r.data);
        setMsg({ kind: 'success', text: 'Kích hoạt thành công.' });
        setKey('');
        await load();
      } else setMsg({ kind: 'error', text: r.error?.message ?? 'Kích hoạt thất bại' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-4">
      <PageHeader title="Quản lý bản quyền" actions={<button className="btn-ghost" onClick={() => void recheck()} disabled={busy}>{busy ? <Spinner /> : <RefreshCw className="h-4 w-4" />} Xác thực lại</button>} />
      {!hasSession && (
        <Alert kind="warn">
          <div className="flex items-center justify-between gap-3">
            <span>Phiên đăng nhập không còn (ứng dụng đang dùng bản quyền ngoại tuyến). Đăng nhập lại để xác thực với máy chủ và xem mã bản quyền.</span>
            <button className="btn-ghost shrink-0" onClick={() => void logout()}>Đăng nhập lại</button>
          </div>
        </Alert>
      )}
      <div className="card">
        <h2 className="mb-2 font-semibold">Thiết bị này</h2>
        {license.status === 'valid' ? (
          <div className="grid gap-1 text-sm sm:grid-cols-2">
            <div>Gói: <b>{planLabel[license.payload.plan]}</b></div>
            <div>Hết hạn: <b>{fmtDate(license.payload.licenseExpiresAt)}</b> ({daysLeft(license.payload.licenseExpiresAt)} ngày)</div>
            <div>Số thiết bị tối đa: {license.payload.maxDevices}</div>
            <div>Dùng ngoại tuyến tới: {fmtDate(license.payload.leaseExpiresAt)}</div>
            <div>Xác thực gần nhất: {fmtDate(license.lastCheckAt)}</div>
            <div>Mã thiết bị: {info.deviceId}</div>
          </div>
        ) : (
          <Alert kind="error">{license.message}</Alert>
        )}
        <p className="mt-3 text-xs text-slate-500">Ứng dụng tự xác thực với máy chủ mỗi 6 giờ khi có Internet. Khi ngoại tuyến, bản quyền được dùng tối đa tới thời điểm "Dùng ngoại tuyến tới". Muốn chuyển sang máy khác, hãy liên hệ chủ sở hữu phần mềm.</p>
      </div>
      <div className="card">
        <h2 className="mb-3 font-semibold">Mã bản quyền của tài khoản</h2>
        {err && <Alert kind="error">{err}</Alert>}
        {!mine && !err && hasSession && <Spinner />}
        {mine && mine.length === 0 && <p className="text-sm text-slate-500">Chưa có mã nào.</p>}
        {mine && mine.length > 0 && (
          <table className="table">
            <thead><tr><th>Mã</th><th>Gói</th><th>Trạng thái</th><th>Kích hoạt</th><th>Hết hạn</th></tr></thead>
            <tbody>
              {mine.map((l) => (
                <tr key={l.id}>
                  <td className="font-mono">…{l.keyHint}</td>
                  <td>{planLabel[l.plan]}</td>
                  <td>{l.isExpired ? <Badge tone="red">Hết hạn</Badge> : <Badge tone={l.status === 'active' ? 'green' : 'red'}>{statusLabel[l.status]}</Badge>}</td>
                  <td>{fmtDate(l.activatedAt)}</td>
                  <td>{fmtDate(l.expiresAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <form onSubmit={activate} className="mt-4 flex gap-2">
          <input className="input font-mono" placeholder="Nhập mã mới / mã gia hạn: EDU-XXXXX-..." value={key} onChange={(e) => setKey(e.target.value)} aria-label="Mã bản quyền mới" />
          <button className="btn-primary shrink-0" disabled={busy || key.trim().length < 10}>Kích hoạt</button>
        </form>
        {msg && <div className="mt-2"><Alert kind={msg.kind}>{msg.text}</Alert></div>}
      </div>
      <div className="card">
        <h2 className="mb-3 font-semibold">Kết nối máy chủ</h2>
        <ServerSettings info={infoState} onInfo={setInfoState} />
      </div>
    </div>
  );
}
