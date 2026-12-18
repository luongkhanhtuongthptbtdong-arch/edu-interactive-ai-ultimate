import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../../lib/bridge';
import { Alert, Spinner } from '../../components/ui';
import { fmtDate } from '../../lib/format';

interface Status {
  startedAt: string; uptimeSec: number; node: string; dbLatencyMs: number; licenseKeyId: string; offlineGraceDays: number;
  memory: { rssMb: number; heapUsedMb: number }; host: { loadAvg: number[]; freeMemMb: number; totalMemMb: number }; counts: Record<string, number>;
}
const COUNT_LABELS: Record<string, string> = {
  users: 'Người dùng', licenses: 'Mã bản quyền', active_licenses: 'Mã đang hiệu lực', active_devices: 'Thiết bị hoạt động',
  logins_24h: 'Đăng nhập 24h', failed_logins_24h: 'Đăng nhập lỗi 24h',
};

export function StatusAdmin() {
  const [s, setS] = useState<Status | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = () => {
    setErr(null);
    api<Status>('GET', '/api/admin/status').then(setS).catch((e: Error) => setErr(e.message));
  };
  useEffect(load, []);
  return (
    <div className="space-y-3">
      <button className="btn-ghost" onClick={load}><RefreshCw className="h-4 w-4" /> Làm mới</button>
      {err && <Alert kind="error">{err}</Alert>}
      {!s && !err && <Spinner />}
      {s && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {Object.entries(s.counts).map(([k, v]) => (
              <div key={k} className="card"><div className="text-xs uppercase text-slate-500">{COUNT_LABELS[k] ?? k}</div><div className="text-2xl font-bold">{v}</div></div>
            ))}
          </div>
          <div className="card grid gap-1 text-sm sm:grid-cols-2">
            <div>Khởi động: {fmtDate(s.startedAt)} (uptime {Math.floor(s.uptimeSec / 3600)}h{Math.floor((s.uptimeSec % 3600) / 60)}m)</div>
            <div>Node.js: {s.node}</div>
            <div>Độ trễ CSDL: {s.dbLatencyMs} ms</div>
            <div>Bộ nhớ tiến trình: {s.memory.rssMb} MB (heap {s.memory.heapUsedMb} MB)</div>
            <div>Máy chủ: RAM trống {s.host.freeMemMb}/{s.host.totalMemMb} MB · load {s.host.loadAvg.map((x) => x.toFixed(2)).join(' / ')}</div>
            <div>Khóa ký bản quyền: {s.licenseKeyId} · Offline tối đa {s.offlineGraceDays} ngày</div>
          </div>
        </>
      )}
    </div>
  );
}
