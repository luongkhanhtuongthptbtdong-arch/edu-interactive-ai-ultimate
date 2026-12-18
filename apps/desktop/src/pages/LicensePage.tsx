import { useEffect, useState, type FormEvent } from 'react';
import { RefreshCw } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useApp } from '../lib/app-context';
import { api, edu } from '../lib/bridge';
import { Alert, Badge, PageHeader, Spinner } from '../components/ui';
import { ServerSettings } from '../components/ServerSettings';
import { daysLeft, fmtDate, planLabel, statusLabel } from '../lib/format';
import { AdminPanel } from './admin/AdminPanel';

interface MyLicense { id: string; keyHint: string; plan: string; status: string; activatedAt: string | null; expiresAt: string | null; maxDevices: number; isExpired: boolean }

export function LicensePage() {
  const { user, info } = useApp();
  if (info.mode === 'local') return <LocalLicense />;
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

/** Chế độ lớp học trên máy này: mã kích hoạt ngoại tuyến, gia hạn bằng mã mới, đổi tên hiển thị, đổi cách dùng. */
function LocalLicense() {
  const { license, setLicense, info, changeMode } = useApp();
  const [code, setCode] = useState('');
  const [name, setName] = useState(info.teacherName);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const renew = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const r = await edu().activateOffline(code);
      if (r.ok) {
        setLicense(r.state);
        setCode('');
        setMsg({ kind: 'success', text: 'Đã cập nhật mã kích hoạt.' });
      } else setMsg({ kind: 'error', text: r.message });
    } finally {
      setBusy(false);
    }
  };
  const saveName = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await edu().localClass.setTeacherName(name);
      setMsg(r.ok ? { kind: 'success', text: 'Đã đổi tên hiển thị (học sinh thấy tên mới ở phiên sau).' } : { kind: 'error', text: r.error.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-4">
      <PageHeader title="Bản quyền · Lớp học trên máy này" />
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <div className="card space-y-2 text-sm">
        <div>Mã máy: <b className="font-mono" data-testid="machine-code">{info.machineCode}</b></div>
        {license.status === 'valid' ? (
          <div className="grid gap-1 sm:grid-cols-2">
            <div>Gói: <b>{planLabel[license.payload.plan]}</b></div>
            <div>Hết hạn: <b>{fmtDate(license.payload.licenseExpiresAt)}</b> ({daysLeft(license.payload.licenseExpiresAt)} ngày)</div>
          </div>
        ) : (
          <Alert kind="error">{license.message}</Alert>
        )}
        <form onSubmit={renew} className="space-y-2 pt-2">
          <label className="label" htmlFor="renew-code">Gia hạn: dán mã kích hoạt mới</label>
          <textarea id="renew-code" className="input h-20 font-mono text-xs" placeholder="EDU1.…" value={code} onChange={(e) => setCode(e.target.value)} />
          <button className="btn-primary" disabled={busy || code.trim().length < 20}>Cập nhật mã</button>
        </form>
      </div>
      <form className="card flex flex-wrap items-end gap-2" onSubmit={saveName}>
        <div className="flex-1">
          <label className="label" htmlFor="tname">Tên hiển thị của giáo viên</label>
          <input id="tname" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
        </div>
        <button className="btn-ghost border border-slate-300 dark:border-navy-700" disabled={busy}>Lưu tên</button>
      </form>
      <div className="card flex flex-wrap gap-2">
        <button className="btn-ghost" onClick={changeMode}>Đổi cách dùng (máy chủ của trường)</button>
        <NavLink className="btn-ghost" to="/owner-tools">Chủ sở hữu: cấp mã kích hoạt</NavLink>
      </div>
      <p className="text-xs text-slate-500">
        Dữ liệu lớp học, bài làm của học sinh và API key AI chỉ lưu trên máy này (thư mục dữ liệu của ứng dụng). Mã kích hoạt kiểm tra bằng chữ ký số,
        không cần Internet.
      </p>
    </div>
  );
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
