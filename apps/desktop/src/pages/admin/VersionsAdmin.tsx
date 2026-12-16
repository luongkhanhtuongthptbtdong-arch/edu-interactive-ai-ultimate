import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '../../lib/bridge';
import { Alert, Badge, Spinner } from '../../components/ui';
import { fmtDate } from '../../lib/format';

interface Version { id: string; version: string; channel: string; release_notes: string; download_url: string | null; min_supported: boolean; published_at: string }

export function VersionsAdmin() {
  const [items, setItems] = useState<Version[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState({ version: '', channel: 'stable', releaseNotes: '', downloadUrl: '', minSupported: false });
  const load = useCallback(() => api<{ items: Version[] }>('GET', '/api/admin/versions').then((r) => setItems(r.items)).catch((e: Error) => setErr(e.message)), []);
  useEffect(() => {
    void load();
  }, [load]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      await api('POST', '/api/admin/versions', { ...form, downloadUrl: form.downloadUrl || undefined });
      setForm({ version: '', channel: 'stable', releaseNotes: '', downloadUrl: '', minSupported: false });
      await load();
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  };
  const remove = async (v: Version) => {
    if (!window.confirm(`Xóa phiên bản ${v.version}?`)) return;
    try {
      await api('DELETE', `/api/admin/versions/${v.id}`);
      await load();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="card grid gap-3 sm:grid-cols-4">
        <div><label className="label" htmlFor="v">Phiên bản</label><input id="v" className="input" placeholder="0.2.0" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} required /></div>
        <div><label className="label" htmlFor="ch">Kênh</label><select id="ch" className="input" value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}><option value="stable">Ổn định</option><option value="beta">Beta</option></select></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="url">Link tải (HTTPS)</label><input id="url" className="input" value={form.downloadUrl} onChange={(e) => setForm({ ...form, downloadUrl: e.target.value })} /></div>
        <div className="sm:col-span-4"><label className="label" htmlFor="notes">Ghi chú phát hành</label><textarea id="notes" className="input h-20" value={form.releaseNotes} onChange={(e) => setForm({ ...form, releaseNotes: e.target.value })} /></div>
        <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" checked={form.minSupported} onChange={(e) => setForm({ ...form, minSupported: e.target.checked })} /> Bắt buộc cập nhật (phiên bản thấp hơn phải nâng cấp)</label>
        <button className="btn-primary">Công bố phiên bản</button>
      </form>
      {err && <Alert kind="error">{err}</Alert>}
      <div className="card overflow-x-auto p-0">
        {!items ? <div className="p-5"><Spinner /></div> : (
          <table className="table">
            <thead><tr><th>Phiên bản</th><th>Kênh</th><th>Ngày</th><th>Ghi chú</th><th></th></tr></thead>
            <tbody>
              {items.map((v) => (
                <tr key={v.id}>
                  <td className="font-semibold">{v.version} {v.min_supported && <Badge tone="red">Bắt buộc</Badge>}</td>
                  <td>{v.channel}</td><td>{fmtDate(v.published_at)}</td><td className="max-w-md truncate">{v.release_notes}</td>
                  <td><button className="btn-ghost px-2 py-1 text-xs text-red-600" onClick={() => void remove(v)}>Xóa</button></td>
                </tr>
              ))}
              {items.length === 0 && <tr><td colSpan={5} className="text-slate-500">Chưa công bố phiên bản nào.</td></tr>}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
