import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, PlugZap, Trash2 } from 'lucide-react';
import { useApp } from '../lib/app-context';
import { api, edu } from '../lib/bridge';
import { Alert, Badge, PageHeader, Spinner } from '../components/ui';
import { fmtDate } from '../lib/format';

type Provider = 'openai' | 'gemini';
interface Settings {
  enabled: boolean; primaryProvider: Provider; fallbackProvider: Provider | null; openaiModel: string; geminiModel: string;
  temperature: number; maxOutputTokens: number; dailyRequestsPerUser: number; monthlyBudgetUsd: number; prices: Record<string, { input: number; output: number }>;
}
interface KeyInfo { configured: boolean; hint: string | null; updatedAt: string | null }
interface Usage {
  monthCostUsd: number;
  byDay: { day: string; requests: number; input_tokens: number; output_tokens: number; cost_usd: number; errors: number }[];
  byUser: { email: string | null; requests: number; cost_usd: number }[];
  byModel: { provider: string; model: string; calls: number; input_tokens: number; output_tokens: number; cost_usd: number }[];
}
const PROVIDER_LABEL: Record<Provider, string> = { openai: 'OpenAI (GPT)', gemini: 'Google Gemini' };

export function AiSettingsPage() {
  const { user, info } = useApp();
  // Chế độ trên máy này: giáo viên tự nhập API key của mình; key được mã hóa trong CSDL trên máy, không gửi đi đâu ngoài nhà cung cấp AI.
  return user.role === 'super_admin' || info.mode === 'local' ? <OwnerAiSettings local={info.mode === 'local'} /> : <TeacherAiStatus />;
}

export function useAiStatus() {
  const [status, setStatus] = useState<{ ready: boolean; message: string | null; primaryProvider: string; fallbackProvider: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<typeof status>('GET', '/api/ai/status').then(setStatus).catch((e: Error) => setError(e.message));
  }, []);
  return { status, error };
}

function TeacherAiStatus() {
  const { status, error } = useAiStatus();
  return (
    <div className="max-w-3xl">
      <PageHeader title="Cài đặt AI" subtitle="API key AI do chủ sở hữu phần mềm cấu hình trên máy chủ — giáo viên không cần và không thể xem API key." />
      <div className="card space-y-3">
        {error && <Alert kind="error">{error}</Alert>}
        {!status && !error && <Spinner />}
        {status && (status.ready ? (
          <Alert kind="success">AI đã sẵn sàng. Nhà cung cấp chính: {PROVIDER_LABEL[status.primaryProvider as Provider]}{status.fallbackProvider ? `, dự phòng: ${PROVIDER_LABEL[status.fallbackProvider as Provider]}` : ''}.</Alert>
        ) : (
          <Alert kind="warn">{status.message}</Alert>
        ))}
        <p className="text-sm text-slate-500">Chức năng AI cần Internet và bản quyền còn hiệu lực. Soạn thảo, xem lại giáo án và ngân hàng câu hỏi đã lưu vẫn dùng được khi ngoại tuyến.</p>
      </div>
    </div>
  );
}

function OwnerAiSettings({ local = false }: { local?: boolean }) {
  const [s, setS] = useState<Settings | null>(null);
  const [keys, setKeys] = useState<Record<Provider, KeyInfo> | null>(null);
  const [enc, setEnc] = useState(true);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [priceText, setPriceText] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await api<{ settings: Settings; keys: Record<Provider, KeyInfo>; encryptionConfigured: boolean }>('GET', '/api/admin/ai/settings');
      setS(r.settings);
      setKeys(r.keys);
      setEnc(r.encryptionConfigured);
      setPriceText(Object.entries(r.settings.prices).map(([m, p]) => `${m}=${p.input}/${p.output}`).join('\n'));
      setUsage(await api<Usage>('GET', '/api/admin/ai/usage?days=30'));
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (!s) return;
    setErr(null);
    setMsg(null);
    const prices: Settings['prices'] = {};
    for (const line of priceText.split('\n').map((l) => l.trim()).filter(Boolean)) {
      const m = line.match(/^([\w.\-/:]+)\s*=\s*([\d.]+)\s*\/\s*([\d.]+)$/);
      if (!m) return setErr(`Dòng đơn giá không hợp lệ: "${line}" (định dạng: tên-mô-hình=giá_vào/giá_ra)`);
      prices[m[1]!] = { input: Number(m[2]), output: Number(m[3]) };
    }
    try {
      await api('PUT', '/api/admin/ai/settings', { ...s, prices });
      setMsg('Đã lưu cấu hình AI.');
      await load();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  if (!s || !keys) return <div><PageHeader title="Cài đặt AI" />{err ? <Alert kind="error">{err}</Alert> : <Spinner />}</div>;
  const num = (v: string) => (v === '' ? 0 : Number(v));

  return (
    <div className="max-w-5xl space-y-4">
      <PageHeader
        title="Cài đặt AI"
        subtitle={local
          ? 'Lớp học trên máy này: API key của thầy/cô được mã hóa AES-256-GCM và chỉ lưu trên máy này; học sinh không bao giờ thấy.'
          : 'AI Gateway phía máy chủ — API key được mã hóa AES-256-GCM, không bao giờ gửi tới ứng dụng giáo viên/học sinh.'}
      />
      {!enc && <Alert kind="error">Máy chủ chưa đặt biến môi trường <code>AI_KEYS_ENCRYPTION_KEY</code> nên chưa thể lưu API key. Xem docs/DEPLOYMENT.md.</Alert>}
      <Alert kind="info">API key phải lấy từ trang nhà phát triển của nhà cung cấp (OpenAI Platform hoặc Google AI Studio) và có phát sinh chi phí theo lượng dùng. Tài khoản ChatGPT Plus / Gemini Advanced <b>không</b> cung cấp API key.</Alert>
      <div className="grid gap-4 md:grid-cols-2">
        {(['openai', 'gemini'] as const).map((p) => (
          <KeyCard key={p} provider={p} info={keys[p]} disabled={!enc} onChanged={() => void load()} />
        ))}
      </div>
      <div className="card grid gap-3 sm:grid-cols-3">
        <h2 className="font-semibold sm:col-span-3">Định tuyến, mô hình và hạn mức</h2>
        <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} /> Bật chức năng AI cho giáo viên</label>
        <div><label className="label" htmlFor="pp">Nhà cung cấp chính</label>
          <select id="pp" className="input" value={s.primaryProvider} onChange={(e) => { const v = e.target.value as Provider; setS({ ...s, primaryProvider: v, fallbackProvider: s.fallbackProvider === v ? null : s.fallbackProvider }); }}>
            <option value="openai">OpenAI (GPT)</option><option value="gemini">Google Gemini</option></select></div>
        <div><label className="label" htmlFor="fp">Dự phòng khi lỗi/hết hạn mức</label>
          <select id="fp" className="input" value={s.fallbackProvider ?? ''} onChange={(e) => setS({ ...s, fallbackProvider: (e.target.value || null) as Provider | null })}>
            <option value="">Không dùng</option>{s.primaryProvider !== 'openai' && <option value="openai">OpenAI (GPT)</option>}{s.primaryProvider !== 'gemini' && <option value="gemini">Google Gemini</option>}</select></div>
        <div />
        <div><label className="label" htmlFor="om">Mô hình OpenAI</label><input id="om" className="input" value={s.openaiModel} onChange={(e) => setS({ ...s, openaiModel: e.target.value })} /></div>
        <div><label className="label" htmlFor="gm">Mô hình Gemini</label><input id="gm" className="input" value={s.geminiModel} onChange={(e) => setS({ ...s, geminiModel: e.target.value })} /></div>
        <div><label className="label" htmlFor="tp">Nhiệt độ (0–2)</label><input id="tp" type="number" step="0.1" min={0} max={2} className="input" value={s.temperature} onChange={(e) => setS({ ...s, temperature: num(e.target.value) })} /></div>
        <div><label className="label" htmlFor="mt">Token đầu ra tối đa</label><input id="mt" type="number" className="input" value={s.maxOutputTokens} onChange={(e) => setS({ ...s, maxOutputTokens: num(e.target.value) })} /></div>
        <div><label className="label" htmlFor="dl">Lượt/giáo viên/ngày (0 = không giới hạn)</label><input id="dl" type="number" min={0} className="input" value={s.dailyRequestsPerUser} onChange={(e) => setS({ ...s, dailyRequestsPerUser: num(e.target.value) })} /></div>
        <div><label className="label" htmlFor="mb">Ngân sách tháng USD (0 = không giới hạn)</label><input id="mb" type="number" min={0} step="0.01" className="input" value={s.monthlyBudgetUsd} onChange={(e) => setS({ ...s, monthlyBudgetUsd: num(e.target.value) })} /></div>
        <div className="sm:col-span-3">
          <label className="label" htmlFor="pr">Đơn giá (USD / 1 triệu token) — mỗi dòng: mô-hình=giá_vào/giá_ra</label>
          <textarea id="pr" className="input h-20 font-mono" placeholder="gpt-4.1-mini=0.40/1.60" value={priceText} onChange={(e) => setPriceText(e.target.value)} />
          <p className="mt-1 text-xs text-slate-500">Tự nhập theo bảng giá hiện hành của nhà cung cấp. Mô hình không có đơn giá được tính chi phí 0 (ngân sách tháng sẽ không chặn được).</p>
        </div>
        {err && <div className="sm:col-span-3"><Alert kind="error">{err}</Alert></div>}
        {msg && <div className="sm:col-span-3"><Alert kind="success">{msg}</Alert></div>}
        <div className="sm:col-span-3"><button className="btn-primary" onClick={() => void save()}>Lưu cấu hình</button></div>
      </div>
      {usage && (
        <div className="card space-y-3">
          <h2 className="font-semibold">Nhật ký sử dụng 30 ngày · Chi phí tháng này: ${usage.monthCostUsd.toFixed(4)}</h2>
          <table className="table"><thead><tr><th>Ngày</th><th>Yêu cầu</th><th>Token vào</th><th>Token ra</th><th>Chi phí (USD)</th><th>Lỗi</th></tr></thead>
            <tbody>{usage.byDay.map((d) => <tr key={d.day}><td>{new Date(d.day).toLocaleDateString('vi-VN')}</td><td>{d.requests}</td><td>{d.input_tokens}</td><td>{d.output_tokens}</td><td>{(d.cost_usd ?? 0).toFixed(4)}</td><td>{d.errors}</td></tr>)}
              {usage.byDay.length === 0 && <tr><td colSpan={6} className="text-slate-500">Chưa có lượt dùng.</td></tr>}</tbody></table>
          <div className="grid gap-4 md:grid-cols-2">
            <table className="table"><thead><tr><th>Giáo viên</th><th>Yêu cầu</th><th>USD</th></tr></thead>
              <tbody>{usage.byUser.map((u) => <tr key={u.email ?? '-'}><td>{u.email ?? '—'}</td><td>{u.requests}</td><td>{(u.cost_usd ?? 0).toFixed(4)}</td></tr>)}</tbody></table>
            <table className="table"><thead><tr><th>Mô hình</th><th>Lượt gọi</th><th>USD</th></tr></thead>
              <tbody>{usage.byModel.map((m) => <tr key={m.provider + m.model}><td>{m.provider}/{m.model}</td><td>{m.calls}</td><td>{(m.cost_usd ?? 0).toFixed(4)}</td></tr>)}</tbody></table>
          </div>
        </div>
      )}
    </div>
  );
}

function KeyCard({ provider, info, disabled, onChanged }: { provider: Provider; info: KeyInfo; disabled: boolean; onChanged: () => void }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ kind: 'success' | 'error'; text: string; models?: string[] } | null>(null);

  const test = async (useNew: boolean) => {
    setBusy(true);
    setResult(null);
    try {
      const r = await api<{ ok: boolean; latencyMs: number; models?: string[]; message?: string }>('POST', `/api/admin/ai/test/${provider}`, useNew ? { apiKey: key.trim() } : {});
      setResult(r.ok ? { kind: 'success', text: `Kết nối thành công (${r.latencyMs} ms). ${r.models?.length ?? 0} mô hình khả dụng.`, models: r.models } : { kind: 'error', text: r.message ?? 'Kết nối thất bại' });
    } catch (e) {
      setResult({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    setBusy(true);
    try {
      await api('PUT', `/api/admin/ai/keys/${provider}`, { apiKey: key.trim() });
      setKey('');
      setResult({ kind: 'success', text: 'Đã lưu API key (mã hóa).' });
      onChanged();
    } catch (e) {
      setResult({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!window.confirm(`Xóa API key ${PROVIDER_LABEL[provider]}?`)) return;
    await api('DELETE', `/api/admin/ai/keys/${provider}`).catch((e: Error) => setResult({ kind: 'error', text: e.message }));
    onChanged();
  };

  return (
    <div className="card space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">{PROVIDER_LABEL[provider]}</h2>
        {info.configured ? <Badge tone="green"><CheckCircle2 className="mr-1 h-3 w-3" /> Đã cấu hình {info.hint}</Badge> : <Badge tone="amber">Chưa có API key</Badge>}
      </div>
      {info.updatedAt && <div className="text-xs text-slate-500">Cập nhật: {fmtDate(info.updatedAt)}</div>}
      <input type="password" autoComplete="off" className="input font-mono" placeholder={provider === 'openai' ? 'sk-...' : 'AIza...'} value={key} onChange={(e) => setKey(e.target.value)} disabled={disabled} aria-label={`API key ${PROVIDER_LABEL[provider]}`} />
      <div className="flex flex-wrap gap-2">
        <button className="btn-ghost" disabled={busy || key.trim().length < 10} onClick={() => void test(true)}><PlugZap className="h-4 w-4" /> Kiểm tra key mới</button>
        <button className="btn-primary" disabled={busy || disabled || key.trim().length < 10} onClick={() => void save()}>Lưu key</button>
        {info.configured && <button className="btn-ghost" disabled={busy} onClick={() => void test(false)}>{busy ? <Spinner /> : <PlugZap className="h-4 w-4" />} Kiểm tra key đã lưu</button>}
        {info.configured && <button className="btn-ghost text-red-600" onClick={() => void remove()} aria-label="Xóa key"><Trash2 className="h-4 w-4" /></button>}
      </div>
      {result && <Alert kind={result.kind}>{result.text}</Alert>}
      {result?.models && result.models.length > 0 && (
        <details className="text-xs"><summary className="cursor-pointer text-slate-500">Danh sách mô hình</summary><div className="mt-1 max-h-32 overflow-auto font-mono">{result.models.join(', ')}</div></details>
      )}
      <p className="text-xs text-slate-500">Lấy key tại: {provider === 'openai' ? (
        <button className="underline" onClick={() => void edu().openExternal('https://platform.openai.com/api-keys')}>platform.openai.com/api-keys</button>
      ) : (
        <button className="underline" onClick={() => void edu().openExternal('https://aistudio.google.com/apikey')}>aistudio.google.com/apikey</button>
      )}</p>
    </div>
  );
}
