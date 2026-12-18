import { useState, type FormEvent } from 'react';
import { Copy, KeyRound } from 'lucide-react';
import { edu, type AppInfo, type LicenseState } from '../lib/bridge';
import { Alert, Spinner } from '../components/ui';
import { fmtDate } from '../lib/format';
import { OwnerToolsPage } from './OwnerToolsPage';

/** Kích hoạt chế độ lớp học trên máy này bằng mã ngoại tuyến (không cần Internet). */
export function LocalActivationPage({ info, license, onLicense, onChangeMode }: {
  info: AppInfo; license: LicenseState; onLicense: (s: LicenseState) => void; onChangeMode: () => void;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [ownerTools, setOwnerTools] = useState(false);

  if (ownerTools) return <div className="h-full overflow-y-auto p-6"><OwnerToolsPage onBack={() => setOwnerTools(false)} /></div>;

  const activate = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await edu().activateOffline(code);
      if (r.ok) onLicense(r.state);
      else setError(r.message);
    } finally {
      setBusy(false);
    }
  };
  const copyMachine = async () => {
    await navigator.clipboard.writeText(info.machineCode);
    setCopied(true);
  };

  return (
    <div className="flex h-full items-center justify-center overflow-y-auto p-6">
      <div className="card w-full max-w-xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gold-500 text-navy-950"><KeyRound className="h-6 w-6" /></div>
          <div>
            <h1 className="text-xl font-bold">Kích hoạt trên máy này</h1>
            <p className="text-sm text-slate-500">Bước 1: gửi Mã máy cho người cấp mã. Bước 2: dán mã kích hoạt nhận được.</p>
          </div>
        </div>
        {license.status !== 'none' && license.status !== 'valid' && (
          <Alert kind="error">{license.message}{license.payload ? ` (hết hạn: ${fmtDate(license.payload.licenseExpiresAt)})` : ''}</Alert>
        )}
        <div>
          <div className="label">Mã máy của thầy/cô</div>
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-slate-100 px-3 py-2 font-mono text-xl font-bold tracking-wider dark:bg-navy-800" data-testid="machine-code">{info.machineCode}</span>
            <button type="button" className="btn-ghost" onClick={() => void copyMachine()}><Copy className="h-4 w-4" /> {copied ? 'Đã chép' : 'Chép'}</button>
          </div>
          <p className="mt-1 text-xs text-slate-500">Mã máy không chứa thông tin cá nhân; chỉ dùng để mã kích hoạt chạy đúng trên máy này.</p>
        </div>
        <form onSubmit={activate} className="space-y-2">
          <label className="label" htmlFor="offline-code">Mã kích hoạt (bắt đầu bằng EDU1.)</label>
          <textarea id="offline-code" className="input h-28 font-mono text-xs" placeholder="EDU1.…" value={code} onChange={(e) => setCode(e.target.value)} required />
          {error && <Alert kind="error">{error}</Alert>}
          <button className="btn-primary w-full" disabled={busy || code.trim().length < 20}>{busy && <Spinner />} Kích hoạt</button>
        </form>
        <div className="flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-3 text-sm dark:border-navy-800">
          <button className="btn-ghost" onClick={onChangeMode}>Đổi cách dùng (máy chủ của trường)</button>
          <button className="btn-ghost" onClick={() => setOwnerTools(true)}>Tôi là chủ sở hữu phần mềm → cấp mã</button>
        </div>
      </div>
    </div>
  );
}
