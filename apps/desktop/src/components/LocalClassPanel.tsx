import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, Smartphone, Wifi } from 'lucide-react';
import { edu, type FirewallStatus, type LocalStatus } from '../lib/bridge';
import { Alert, Spinner } from './ui';

const KIND: Record<string, string> = { wifi: 'Wi-Fi', ethernet: 'Dây mạng', hotspot: 'Điểm phát của laptop', other: 'Mạng khác' };

/**
 * Lớp học trên máy này: hướng dẫn kết nối điện thoại học sinh (cùng Wi-Fi), chọn mạng khi laptop có nhiều mạng,
 * và mở tường lửa Windows bằng một nút bấm.
 */
export function LocalClassPanel({ onChanged }: { onChanged?: () => void }) {
  const [st, setSt] = useState<LocalStatus | null>(null);
  const [fw, setFw] = useState<FirewallStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [s, f] = await Promise.all([edu().localClass.status(), edu().localClass.firewallStatus()]);
    setSt(s);
    setFw(f);
  }, []);
  useEffect(() => {
    void load();
    // Giáo viên có thể đổi Wi-Fi / bật điểm phát trong giờ học: cập nhật danh sách mạng định kỳ.
    const t = setInterval(() => void load(), 10_000);
    return () => clearInterval(t);
  }, [load]);

  const choose = async (address: string) => {
    setSt(await edu().localClass.setAddress(address || null));
    onChanged?.();
  };
  const openFirewall = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await edu().localClass.allowFirewall();
      if (r.ok) setFw(r.data);
      else setErr(r.error.message);
    } finally {
      setBusy(false);
    }
  };

  if (!st) return null;
  const current = st.studentBaseUrl ? new URL(st.studentBaseUrl).hostname : null;
  return (
    <div className="w-full space-y-2" data-testid="local-class-panel">
      {!st.addresses.length && !current ? (
        <Alert kind="warn">
          Laptop chưa kết nối Wi-Fi nào nên điện thoại học sinh chưa vào được. Hãy kết nối laptop vào Wi-Fi của lớp, <b>hoặc</b> bật
          “Điểm phát sóng cá nhân” trên điện thoại của thầy/cô rồi cho laptop và học sinh cùng bắt Wi-Fi đó.
        </Alert>
      ) : (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-navy-800/50">
          <Wifi className="h-4 w-4 text-navy-700 dark:text-gold-400" />
          <span>Học sinh cần bắt <b>cùng Wi-Fi</b> với laptop này.</span>
          {st.addresses.length > 1 && (
            <label className="flex items-center gap-2">
              Mạng dùng cho QR:
              <select className="input w-auto py-1" value={current ?? ''} onChange={(e) => void choose(e.target.value)} aria-label="Mạng dùng cho QR">
                {st.addresses.map((a) => <option key={a.address} value={a.address}>{KIND[a.kind]} · {a.name} · {a.address}</option>)}
              </select>
            </label>
          )}
        </div>
      )}
      {fw?.applicable && !fw.allowed && (
        <Alert kind="warn">
          <div className="flex flex-wrap items-center gap-3">
            <span>Tường lửa Windows có thể chặn điện thoại học sinh. Bấm nút bên cạnh rồi chọn <b>Có/Yes</b> ở hộp thoại của Windows (làm một lần).</span>
            <button className="btn-primary" onClick={() => void openFirewall()} disabled={busy}>{busy ? <Spinner /> : <ShieldCheck className="h-4 w-4" />} Cho phép học sinh kết nối</button>
          </div>
        </Alert>
      )}
      {err && <Alert kind="error">{err}</Alert>}
      <details className="text-sm text-slate-600 dark:text-slate-300">
        <summary className="cursor-pointer select-none"><Smartphone className="mr-1 inline h-4 w-4" />Học sinh quét QR mà không mở được trang?</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Kiểm tra điện thoại học sinh đang bắt đúng Wi-Fi của laptop (không dùng 4G).</li>
          <li>Bấm “Cho phép học sinh kết nối” ở trên (nếu có).</li>
          <li>Nhiều Wi-Fi trường chặn các máy nói chuyện với nhau: bật điểm phát Wi-Fi trên điện thoại của thầy/cô, cho laptop và học sinh cùng bắt Wi-Fi đó (khoảng 10–15 em/điện thoại; lớp đông nên dùng bộ phát Wi-Fi riêng).</li>
          <li>Hoặc bật “Mobile hotspot” ngay trên laptop Windows (Cài đặt → Mạng → Điểm phát sóng di động) rồi chọn mạng “Điểm phát của laptop” ở trên.</li>
        </ol>
      </details>
    </div>
  );
}
