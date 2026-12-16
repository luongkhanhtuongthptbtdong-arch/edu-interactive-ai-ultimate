import { useState } from 'react';
import { edu, type AppInfo } from '../lib/bridge';
import { Alert, Spinner } from './ui';

export function ServerSettings({ info, onInfo }: { info: AppInfo; onInfo: (i: AppInfo) => void }) {
  const [url, setUrl] = useState(info.serverUrl);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await edu().setServerUrl(url);
      if (!r.ok) return setMsg({ kind: 'error', text: r.message ?? 'Không lưu được' });
      const h = await edu().serverHealth();
      onInfo({ ...info, serverUrl: r.url! });
      setUrl(r.url!);
      setMsg(h.ok ? { kind: 'success', text: `Đã kết nối máy chủ (phiên bản ${h.data?.version}).` } : { kind: 'error', text: `Đã lưu nhưng chưa kết nối được: ${h.error?.message}` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <label className="label" htmlFor="server-url">Địa chỉ máy chủ</label>
      <div className="flex gap-2">
        <input id="server-url" className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://edu.example.vn" />
        <button className="btn-ghost shrink-0" onClick={() => void save()} disabled={busy || !url.trim()}>
          {busy ? <Spinner /> : 'Lưu & kiểm tra'}
        </button>
      </div>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
    </div>
  );
}
