import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Copy, KeyRound, Lock, Save, ShieldCheck } from 'lucide-react';
import { edu, local, type IssuedCode, type OwnerStatus } from '../lib/bridge';
import { Alert, Badge, PageHeader, Spinner } from '../components/ui';
import { fmtDate, planLabel } from '../lib/format';

const PRESETS = [
  { label: 'Dùng thử 7 ngày', plan: 'trial', days: 7 },
  { label: 'Tiêu chuẩn 1 năm', plan: 'standard', days: 365 },
  { label: 'Pro 1 năm', plan: 'pro', days: 365 },
] as const;

/**
 * Công cụ của CHỦ SỞ HỮU phần mềm: cấp mã kích hoạt cho máy giáo viên (chế độ lớp học trên máy này).
 * Ai cũng mở được trang này, nhưng mã chỉ có giá trị khi được ký bằng khóa riêng có khóa công khai nhúng trong bản cài.
 */
export function OwnerToolsPage({ onBack }: { onBack?: () => void }) {
  const [st, setSt] = useState<OwnerStatus | null>(null);
  const [issued, setIssued] = useState<IssuedCode[]>([]);
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState({ machineCode: '', teacher: '', plan: 'trial' as 'trial' | 'standard' | 'pro', days: 7 });
  const [result, setResult] = useState<{ code: string; record: IssuedCode; trustedByThisBuild: boolean } | null>(null);

  const reload = useCallback(async () => {
    setSt(await edu().owner.status());
    setIssued(await edu().owner.issued());
  }, []);
  useEffect(() => void reload(), [reload]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const create = (e: FormEvent) => {
    e.preventDefault();
    if (pass !== pass2) return setErr('Hai lần nhập mật khẩu không khớp.');
    void run(async () => {
      const r = await local(edu().owner.create(pass));
      setPass('');
      setPass2('');
      setMsg(`Đã tạo và lưu khóa tại: ${r.savedPath}. Hãy sao lưu tệp này ra USB/ổ đĩa khác và nhớ mật khẩu — mất tệp hoặc mật khẩu thì không cấp mã mới được.`);
      await reload();
    });
  };
  const open = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const r = await local(edu().owner.open(pass));
      if (r) setPass('');
      await reload();
    });
  };
  const issue = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      setResult(await local(edu().owner.issue(form)));
      await reload();
    });
  };
  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setMsg('Đã chép mã vào bộ nhớ tạm. Gửi cho giáo viên qua Zalo/email; giáo viên dán vào ô "Mã kích hoạt".');
  };

  if (!st) return <Spinner />;
  return (
    <div className="max-w-4xl space-y-4">
      <PageHeader
        title="Cấp mã kích hoạt (chủ sở hữu)"
        subtitle="Dành riêng cho chủ sở hữu phần mềm. Giáo viên không cần dùng trang này."
        actions={onBack ? <button className="btn-ghost" onClick={onBack}>← Quay lại</button> : undefined}
      />
      {err && <Alert kind="error">{err}</Alert>}
      {msg && <Alert kind="success">{msg}</Alert>}

      {!st.unlocked ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <form className="card space-y-3" onSubmit={open}>
            <h2 className="flex items-center gap-2 font-bold"><KeyRound className="h-5 w-5" /> Mở khóa chủ sở hữu đã có</h2>
            <label className="label" htmlFor="owner-pass">Mật khẩu khóa</label>
            <input id="owner-pass" type="password" className="input" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" />
            <button className="btn-primary" disabled={busy || pass.length < 1}>{busy && <Spinner />} Chọn tệp khóa và mở</button>
          </form>
          <form className="card space-y-3" onSubmit={create}>
            <h2 className="flex items-center gap-2 font-bold"><ShieldCheck className="h-5 w-5" /> Tạo khóa chủ sở hữu (làm MỘT lần)</h2>
            <p className="text-sm text-slate-500">Khóa riêng được mã hóa bằng mật khẩu và lưu vào tệp do bạn chọn — không nằm trong ứng dụng hay gửi đi đâu.</p>
            <input type="password" className="input" placeholder="Mật khẩu (tối thiểu 10 ký tự)" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" aria-label="Mật khẩu khóa mới" />
            <input type="password" className="input" placeholder="Nhập lại mật khẩu" value={pass2} onChange={(e) => setPass2(e.target.value)} autoComplete="new-password" aria-label="Nhập lại mật khẩu khóa mới" />
            <button className="btn-ghost border border-slate-300 dark:border-navy-700" disabled={busy || pass.length < 10}>{busy && <Spinner />} Tạo khóa mới</button>
          </form>
        </div>
      ) : (
        <>
          <section className="card space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <b>Khóa đang mở:</b> <span className="font-mono">{st.fingerprint}</span>
              {st.trustedByThisBuild ? <Badge tone="green">Bản cài này chấp nhận khóa</Badge> : <Badge tone="amber">Bản cài này CHƯA chứa khóa công khai</Badge>}
              <button className="btn-ghost ml-auto" onClick={() => void run(async () => { await edu().owner.lock(); await reload(); })}><Lock className="h-4 w-4" /> Khóa lại</button>
            </div>
            {!st.trustedByThisBuild && (
              <Alert kind="warn">
                Mã ký bằng khóa này chỉ dùng được với bản cài đặt có nhúng khóa công khai tương ứng. Lưu khóa công khai rồi đặt nội dung vào bí mật
                <code> LICENSE_PUBLIC_KEYS_PEM</code> của kho GitHub và chạy lại bước build (xem docs/GIAO_VIEN_LOP_HOC.md, phần chủ sở hữu).
                <div className="mt-2"><button className="btn-ghost" onClick={() => void run(async () => { const p = await local(edu().owner.savePublicKey()); if (p) setMsg(`Đã lưu khóa công khai: ${p}`); })}><Save className="h-4 w-4" /> Lưu khóa công khai (.pem)</button></div>
              </Alert>
            )}
          </section>

          <form className="card grid gap-3 sm:grid-cols-2" onSubmit={issue}>
            <h2 className="font-bold sm:col-span-2">Cấp mã cho một máy giáo viên</h2>
            <div>
              <label className="label" htmlFor="mc">Mã máy (giáo viên gửi)</label>
              <input id="mc" className="input font-mono uppercase" placeholder="XXXXX-XXXXX-XXXXX-XXXXX" value={form.machineCode} onChange={(e) => setForm({ ...form, machineCode: e.target.value })} required />
            </div>
            <div>
              <label className="label" htmlFor="tn">Tên giáo viên / trường (để tự đối chiếu)</label>
              <input id="tn" className="input" value={form.teacher} onChange={(e) => setForm({ ...form, teacher: e.target.value })} required maxLength={120} />
            </div>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              {PRESETS.map((p) => (
                <button type="button" key={p.label} className={`btn-ghost border ${form.plan === p.plan && form.days === p.days ? 'border-navy-700 font-semibold' : 'border-slate-300 dark:border-navy-700'}`} onClick={() => setForm({ ...form, plan: p.plan, days: p.days })}>{p.label}</button>
              ))}
            </div>
            <div>
              <label className="label" htmlFor="plan">Gói</label>
              <select id="plan" className="input" value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value as typeof form.plan })}>
                <option value="trial">Dùng thử</option><option value="standard">Tiêu chuẩn</option><option value="pro">Pro</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="days">Số ngày sử dụng</label>
              <input id="days" type="number" min={1} max={3650} className="input" value={form.days} onChange={(e) => setForm({ ...form, days: Math.max(1, Math.min(3650, Number(e.target.value) || 1)) })} />
            </div>
            <div className="sm:col-span-2"><button className="btn-primary" disabled={busy}>{busy && <Spinner />} Tạo mã kích hoạt</button></div>
          </form>

          {result && (
            <section className="card space-y-2" data-testid="issued-code">
              <div className="font-semibold">Mã cho {result.record.teacher} · {planLabel[result.record.plan]} · hết hạn {fmtDate(result.record.expiresAt)}</div>
              <textarea readOnly className="input h-28 font-mono text-xs" value={result.code} aria-label="Mã kích hoạt vừa tạo" onFocus={(e) => e.currentTarget.select()} />
              <button className="btn-accent" onClick={() => void copy(result.code)}><Copy className="h-4 w-4" /> Chép mã</button>
              <p className="text-xs text-slate-500">Mã chỉ dùng được trên đúng máy có mã máy {result.record.machineCode}. Lưu ý: mã ngoại tuyến không thu hồi được trước hạn — hãy cấp thời hạn phù hợp.</p>
            </section>
          )}
        </>
      )}

      <section className="card">
        <h2 className="mb-2 font-bold">Nhật ký mã đã cấp trên máy này ({issued.length})</h2>
        {issued.length === 0 ? (
          <p className="text-sm text-slate-500">Chưa cấp mã nào.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-slate-500"><th className="py-1">Ngày cấp</th><th>Giáo viên</th><th>Mã máy</th><th>Gói</th><th>Hết hạn</th></tr></thead>
              <tbody>
                {issued.map((r) => (
                  <tr key={r.id} className="border-t border-slate-100 dark:border-navy-800">
                    <td className="py-1">{fmtDate(r.issuedAt)}</td><td>{r.teacher}</td><td className="font-mono">{r.machineCode}</td><td>{planLabel[r.plan]}</td><td>{fmtDate(r.expiresAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
