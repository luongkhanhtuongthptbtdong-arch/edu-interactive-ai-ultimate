import { useState, type FormEvent } from 'react';
import { KeyRound, LogOut, RefreshCw } from 'lucide-react';
import type { PublicUser } from '@edu/shared';
import { edu, type LicenseState } from '../lib/bridge';
import { Alert, Spinner } from '../components/ui';
import { fmtDate } from '../lib/format';

export function ActivationPage({ user, license, onLicense, onLogout }: { user: PublicUser; license: LicenseState; onLicense: (s: LicenseState) => void; onLogout: () => Promise<void> }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activate = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await edu().activateLicense(key.trim().toUpperCase());
      if (r.ok && r.data) onLicense(r.data);
      else setError(r.error?.message ?? 'Kích hoạt thất bại');
    } finally {
      setBusy(false);
    }
  };
  const recheck = async () => {
    setBusy(true);
    try {
      onLicense(await edu().licenseCheckIn());
    } finally {
      setBusy(false);
    }
  };

  const reason = license.status !== 'valid' ? license.message : '';
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="card w-full max-w-lg">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gold-500 text-navy-950"><KeyRound className="h-6 w-6" /></div>
          <div>
            <h1 className="text-xl font-bold">Kích hoạt bản quyền</h1>
            <p className="text-sm text-slate-500">Xin chào {user.fullName}. Nhập mã bản quyền do chủ sở hữu phần mềm cấp.</p>
          </div>
        </div>
        {license.status !== 'none' && <div className="mb-4"><Alert kind={license.status === 'offline_expired' ? 'warn' : 'error'}>{reason}{license.payload ? ` (hết hạn: ${fmtDate(license.payload.licenseExpiresAt)})` : ''}</Alert></div>}
        <form onSubmit={activate} className="space-y-3">
          <label className="label" htmlFor="license-key">Mã bản quyền</label>
          <input id="license-key" className="input font-mono tracking-widest" placeholder="EDU-XXXXX-XXXXX-XXXXX-XXXXX" value={key} onChange={(e) => setKey(e.target.value)} required />
          <p className="text-xs text-slate-500">Mã dùng thử có hiệu lực 7 ngày kể từ lần kích hoạt đầu tiên. Cần kết nối Internet để kích hoạt.</p>
          {error && <Alert kind="error">{error}</Alert>}
          <button className="btn-primary w-full" disabled={busy || key.trim().length < 10}>{busy && <Spinner />} Kích hoạt</button>
        </form>
        <div className="mt-4 flex justify-between border-t border-slate-200 pt-4 dark:border-navy-800">
          <button className="btn-ghost" onClick={() => void recheck()} disabled={busy}><RefreshCw className="h-4 w-4" /> Kiểm tra lại với máy chủ</button>
          <button className="btn-ghost" onClick={() => void onLogout()}><LogOut className="h-4 w-4" /> Đăng xuất</button>
        </div>
      </div>
    </div>
  );
}
