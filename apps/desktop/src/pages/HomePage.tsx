import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Server, ShieldCheck } from 'lucide-react';
import { MODULES } from '@edu/shared';
import { useApp } from '../lib/app-context';
import { edu } from '../lib/bridge';
import { Alert, Badge, PageHeader, Spinner } from '../components/ui';
import { IMPLEMENTED, MODULE_ICONS } from '../components/Layout';
import { daysLeft, fmtDate, planLabel } from '../lib/format';

type Health = { ok: boolean; text: string } | null;
type Latest = { version: string; notes: string; url: string | null; required: boolean } | null;

export function HomePage() {
  const { user, license, info } = useApp();
  const [health, setHealth] = useState<Health>(null);
  const [latest, setLatest] = useState<Latest>(null);

  useEffect(() => {
    void edu().serverHealth().then((h) =>
      setHealth(h.ok ? { ok: true, text: `Máy chủ hoạt động (v${h.data?.version})` } : { ok: false, text: h.error?.message ?? 'Không kết nối được' }),
    );
    void edu().latestVersion().then((v) => {
      if (v.ok && v.data?.updateAvailable && v.data.latest)
        setLatest({ version: v.data.latest.version, notes: v.data.latest.release_notes, url: v.data.latest.download_url, required: v.data.updateRequired });
    });
  }, []);

  return (
    <div>
      <PageHeader title={`Xin chào, ${user.fullName}`} subtitle="Trang chủ EDU INTERACTIVE AI ULTIMATE" />
      {latest && (
        <div className="mb-4">
          <Alert kind={latest.required ? 'error' : 'info'}>
            <div className="flex items-center justify-between gap-3">
              <span>
                {latest.required ? 'Bắt buộc cập nhật' : 'Có phiên bản mới'}: <b>{latest.version}</b> (đang dùng {info.version}). {latest.notes}
              </span>
              {latest.url && (
                <button className="btn-ghost shrink-0" onClick={() => void edu().openExternal(latest.url!)}><Download className="h-4 w-4" /> Tải về</button>
              )}
            </div>
          </Alert>
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card">
          <div className="mb-2 flex items-center gap-2 font-semibold"><ShieldCheck className="h-5 w-5 text-navy-700 dark:text-gold-400" /> Bản quyền</div>
          {license.status === 'valid' ? (
            <div className="space-y-1 text-sm">
              <div>Gói: <Badge tone={license.payload.plan === 'trial' ? 'gold' : 'green'}>{planLabel[license.payload.plan]}</Badge></div>
              <div>Hết hạn: <b>{fmtDate(license.payload.licenseExpiresAt)}</b> (còn {daysLeft(license.payload.licenseExpiresAt)} ngày)</div>
              <div>Dùng ngoại tuyến tới: {fmtDate(license.payload.leaseExpiresAt)}</div>
              <div className="text-slate-500">Xác thực gần nhất: {fmtDate(license.lastCheckAt)}</div>
            </div>
          ) : user.role === 'super_admin' ? (
            <p className="text-sm">Bạn là chủ sở hữu phần mềm. Vào <Link className="font-semibold text-navy-700 underline dark:text-gold-400" to="/license">Quản lý bản quyền</Link> để cấp mã.</p>
          ) : null}
        </div>
        <div className="card">
          <div className="mb-2 flex items-center gap-2 font-semibold"><Server className="h-5 w-5 text-navy-700 dark:text-gold-400" /> Kết nối</div>
          <div className="space-y-1 text-sm">
            <div className="truncate">Máy chủ: {info.serverUrl}</div>
            {health ? <Badge tone={health.ok ? 'green' : 'red'}>{health.text}</Badge> : <Spinner />}
            <div className="text-slate-500">Thiết bị: {info.deviceName} · ID {info.deviceId}</div>
          </div>
        </div>
      </div>
      <h2 className="mb-3 mt-8 text-lg font-bold">Phân hệ</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {MODULES.filter((m) => m.id !== 'home').map((m) => {
          const Icon = MODULE_ICONS[m.id];
          const done = IMPLEMENTED.has(m.id);
          return (
            <Link key={m.id} to={m.path} className="card flex items-start gap-3 p-4 transition hover:border-navy-600 hover:shadow-md">
              <Icon className="mt-0.5 h-5 w-5 shrink-0 text-navy-700 dark:text-gold-400" />
              <div className="min-w-0">
                <div className="text-sm font-semibold">{m.title}</div>
                <div className="mt-1">{done ? <Badge tone="green">Sẵn sàng</Badge> : <Badge>Giai đoạn {m.phase}</Badge>}</div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
