import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Presentation, Trash2 } from 'lucide-react';
import { edu, local, type AddinStatus } from '../lib/bridge';
import { Alert, Badge, Spinner } from './ui';

/**
 * PowerPoint Add-in cho chế độ "Lớp học trên máy này": cài một chạm (Windows), lấy mã ghép nối để đăng nhập trong PowerPoint.
 * Add-in chạy trong PowerPoint trên chính máy này, nạp từ https://localhost (máy chủ nhúng, không mở ra mạng).
 */
export function LocalAddinCard({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const [st, setSt] = useState<AddinStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pair, setPair] = useState<{ code: string; expiresAt: string } | null>(null);
  const [now, setNow] = useState(Date.now());

  const load = useCallback(() => local(edu().localClass.addinStatus()).then(setSt).catch((e: Error) => setErr(e.message)), []);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (!pair) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [pair]);

  const act = async (k: 'install' | 'uninstall' | 'pair') => {
    setBusy(k);
    setErr(null);
    setOk(null);
    try {
      if (k === 'pair') setPair(await local(edu().localClass.addinPairCode()));
      else if (k === 'install') {
        setSt(await local(edu().localClass.addinInstall()));
        setOk('Đã cài. Hãy ĐÓNG hẳn PowerPoint rồi mở lại: nút "EDU INTERACTIVE" xuất hiện ở thẻ Home (Trang đầu). Bấm nút đó, rồi nhập mã ghép nối.');
      } else {
        if (!window.confirm('Gỡ EDU INTERACTIVE khỏi PowerPoint và xóa chứng chỉ localhost khỏi Windows?')) return;
        setSt(await local(edu().localClass.addinUninstall()));
        setOk('Đã gỡ Add-in. Mở lại PowerPoint để nút biến mất.');
      }
    } catch (e) {
      setErr((e as Error).message);
      void load();
    } finally {
      setBusy(null);
    }
  };
  const left = pair ? Math.max(0, Math.round((new Date(pair.expiresAt).getTime() - now) / 1000)) : 0;
  const installed = !!st?.registered && !!st?.certTrusted;

  return (
    <details className="card mb-4 text-sm" open={defaultOpen} aria-label="PowerPoint Add-in">
      <summary className="cursor-pointer font-semibold">
        <Presentation className="mr-1 inline h-4 w-4" /> PowerPoint Add-in — điều khiển lớp ngay trong PowerPoint{' '}
        {st && (installed ? <Badge tone="green">Đã cài</Badge> : <Badge>Chưa cài</Badge>)}
      </summary>
      <div className="mt-3 space-y-3 text-slate-600 dark:text-slate-300">
        <p>
          Dạy bằng file PowerPoint của thầy/cô như ClassPoint: bảng EDU INTERACTIVE bên phải PowerPoint để mở/đóng/công bố câu hỏi, chèn slide mã vào lớp + QR,
          chèn câu hỏi và công thức vào slide. Học sinh vẫn quét QR bằng điện thoại như bình thường.
        </p>
        {!st ? (
          <Spinner />
        ) : !st.url ? (
          <Alert kind="warn">{st.reason}</Alert>
        ) : (
          <>
            {!st.supported && st.reason && <Alert kind="warn">{st.reason}</Alert>}
            <ol className="list-decimal space-y-1 pl-5">
              <li>
                Bấm <b>Cài vào PowerPoint</b>. Windows sẽ hỏi có tin cậy chứng chỉ “EDU INTERACTIVE localhost CA” không — chọn <b>Yes</b> (chứng chỉ chỉ dùng cho kết nối
                trong chính máy này; ứng dụng đã hủy khóa ký nên không thể dùng nó cho trang web khác).{' '}
                {st.registered && <span className="text-green-700"><CheckCircle2 className="inline h-4 w-4" /> đã đăng ký với PowerPoint</span>}{' '}
                {st.certTrusted && <span className="text-green-700"><CheckCircle2 className="inline h-4 w-4" /> chứng chỉ đã được tin cậy</span>}
              </li>
              <li>Đóng hẳn PowerPoint rồi mở lại; trên thẻ <b>Home</b> có nút <b>EDU INTERACTIVE</b> (nếu không thấy: Home → Add-ins → Developer Add-ins).</li>
              <li>Trong bảng add-in, nhập <b>mã ghép nối</b> bấm lấy ở dưới đây (dùng một lần, hết hạn sau 10 phút).</li>
            </ol>
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn-accent" disabled={!!busy || !st.supported} onClick={() => void act('install')}>
                {busy === 'install' ? <Spinner /> : <Presentation className="h-4 w-4" />} {installed ? 'Cài lại / sửa' : 'Cài vào PowerPoint'}
              </button>
              <button className="btn-primary" disabled={!!busy} onClick={() => void act('pair')}>
                {busy === 'pair' ? <Spinner /> : <KeyRound className="h-4 w-4" />} Lấy mã ghép nối
              </button>
              {(st.registered || st.certTrusted) && (
                <button className="btn-ghost" disabled={!!busy} onClick={() => void act('uninstall')}><Trash2 className="h-4 w-4" /> Gỡ Add-in</button>
              )}
            </div>
            {pair && (
              <div className="flex items-center gap-4 rounded-xl border border-gold-400 bg-gold-50 p-3 dark:bg-navy-800">
                <span className="font-mono text-4xl font-bold tracking-[0.3em] text-navy-900 dark:text-gold-400" data-testid="pair-code">
                  {left > 0 ? `${pair.code.slice(0, 3)} ${pair.code.slice(3)}` : '——— ———'}
                </span>
                <span className="text-xs">{left > 0 ? `Nhập mã này trong bảng EDU INTERACTIVE của PowerPoint. Còn ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}.` : 'Mã đã hết hạn — bấm “Lấy mã ghép nối” để lấy mã mới.'}</span>
              </div>
            )}
            <p className="text-xs text-slate-500">
              Địa chỉ task pane: <code className="select-all" data-testid="addin-url">{st.url}</code> · Manifest: <code className="select-all">{st.manifestPath}</code>. Cần PowerPoint của Microsoft 365 hoặc
              Office 2016 trở lên trên Windows. Ứng dụng EDU phải đang mở khi dùng Add-in.
            </p>
          </>
        )}
        {ok && <Alert kind="success">{ok}</Alert>}
        {err && <Alert kind="error">{err}</Alert>}
      </div>
    </details>
  );
}
