import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Copy, Plus } from 'lucide-react';
import { api } from '../../lib/bridge';
import { Alert, Badge, Modal, Spinner } from '../../components/ui';
import { daysLeft, fmtDate, planLabel, statusLabel } from '../../lib/format';

interface LicenseItem {
  id: string; keyHint: string; plan: 'trial' | 'standard' | 'pro'; durationDays: number; maxDevices: number; status: string; statusReason: string | null;
  note: string | null; activatedAt: string | null; expiresAt: string | null; createdAt: string; isExpired: boolean; ownerEmail?: string | null; activeDevices?: number;
}
interface Device { id: string; fingerprint: string; name: string; platform: string; app_version: string; status: string; first_activated_at: string; last_seen_at: string }
interface Detail { license: LicenseItem; owner: { email: string; fullName: string } | null; devices: Device[]; usage: { id: string; kind: string; created_at: string }[] }

function statusBadge(l: LicenseItem) {
  if (l.status !== 'active') return <Badge tone="red">{statusLabel[l.status]}</Badge>;
  if (l.isExpired) return <Badge tone="red">Hết hạn</Badge>;
  if (!l.activatedAt) return <Badge>Chưa kích hoạt</Badge>;
  return <Badge tone="green">Hoạt động</Badge>;
}

export function LicensesAdmin() {
  const [items, setItems] = useState<LicenseItem[] | null>(null);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [plan, setPlan] = useState('');
  const [page, setPage] = useState(1);
  const [err, setErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const qs = new URLSearchParams({ page: String(page), pageSize: '25' });
      if (q) qs.set('q', q);
      if (status) qs.set('status', status);
      if (plan) qs.set('plan', plan);
      const r = await api<{ items: LicenseItem[]; total: number }>('GET', `/api/admin/licenses?${qs}`);
      setItems(r.items);
      setTotal(r.total);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [page, q, status, plan]);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <input className="input max-w-xs" placeholder="Tìm theo đuôi mã, ghi chú, email" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Tìm kiếm" />
        <select className="input max-w-[180px]" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Lọc trạng thái">
          <option value="">Mọi trạng thái</option><option value="active">Hoạt động</option><option value="unused">Chưa kích hoạt</option>
          <option value="expired">Hết hạn</option><option value="suspended">Tạm khóa</option><option value="revoked">Đã thu hồi</option>
        </select>
        <select className="input max-w-[160px]" value={plan} onChange={(e) => { setPlan(e.target.value); setPage(1); }} aria-label="Lọc gói">
          <option value="">Mọi gói</option><option value="trial">Dùng thử</option><option value="standard">Tiêu chuẩn</option><option value="pro">Chuyên nghiệp</option>
        </select>
        <div className="flex-1" />
        <button className="btn-accent" onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> Tạo mã bản quyền</button>
      </div>
      {err && <Alert kind="error">{err}</Alert>}
      <div className="card overflow-x-auto p-0">
        {!items ? <div className="p-5"><Spinner /></div> : (
          <table className="table">
            <thead><tr><th>Mã</th><th>Gói</th><th>Trạng thái</th><th>Chủ sở hữu</th><th>Thiết bị</th><th>Hết hạn</th><th>Ghi chú</th></tr></thead>
            <tbody>
              {items.map((l) => (
                <tr key={l.id} className="cursor-pointer hover:bg-slate-50 dark:hover:bg-navy-800/50" onClick={() => setSelected(l.id)}>
                  <td className="font-mono">…{l.keyHint}</td>
                  <td>{planLabel[l.plan]} <span className="text-xs text-slate-500">{l.durationDays}n</span></td>
                  <td>{statusBadge(l)}</td>
                  <td className="max-w-[180px] truncate">{l.ownerEmail ?? '—'}</td>
                  <td>{l.activeDevices}/{l.maxDevices}</td>
                  <td>{l.expiresAt ? `${fmtDate(l.expiresAt)}${l.isExpired ? '' : ` (${daysLeft(l.expiresAt)}n)`}` : `${l.durationDays} ngày từ khi kích hoạt`}</td>
                  <td className="max-w-[200px] truncate text-slate-500">{l.note}</td>
                </tr>
              ))}
              {items.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-slate-500">Chưa có mã bản quyền.</td></tr>}
            </tbody>
          </table>
        )}
      </div>
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>Tổng: {total}</span>
        <div className="flex gap-2">
          <button className="btn-ghost px-3 py-1" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Trước</button>
          <span className="py-1">Trang {page}</span>
          <button className="btn-ghost px-3 py-1" disabled={page * 25 >= total} onClick={() => setPage((p) => p + 1)}>Sau</button>
        </div>
      </div>
      {creating && <CreateModal onClose={() => setCreating(false)} onCreated={() => void load()} />}
      {selected && <DetailModal id={selected} onClose={() => setSelected(null)} onChanged={() => void load()} />}
    </div>
  );
}

function CreateModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [plan, setPlan] = useState<'trial' | 'standard' | 'pro'>('trial');
  const [durationDays, setDuration] = useState(365);
  const [maxDevices, setMaxDevices] = useState(1);
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [keys, setKeys] = useState<string[] | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ created: { key: string }[] }>('POST', '/api/admin/licenses', { plan, durationDays, maxDevices, quantity, note: note || undefined });
      setKeys(r.created.map((c) => c.key));
      onCreated();
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (keys)
    return (
      <Modal title="Đã tạo mã bản quyền" onClose={onClose}>
        <Alert kind="warn">Hãy sao chép và lưu lại ngay. Vì lý do bảo mật, máy chủ chỉ lưu bản băm (hash) và <b>không thể hiển thị lại mã đầy đủ</b>.</Alert>
        <textarea readOnly className="input mt-3 h-48 font-mono" value={keys.join('\n')} aria-label="Danh sách mã" />
        <div className="mt-3 flex justify-end gap-2">
          <button className="btn-ghost" onClick={() => void navigator.clipboard.writeText(keys.join('\n'))}><Copy className="h-4 w-4" /> Sao chép</button>
          <button className="btn-primary" onClick={onClose}>Xong</button>
        </div>
      </Modal>
    );

  return (
    <Modal title="Tạo mã bản quyền" onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="plan">Gói</label>
          <select id="plan" className="input" value={plan} onChange={(e) => setPlan(e.target.value as typeof plan)}>
            <option value="trial">Dùng thử 7 ngày</option><option value="standard">Tiêu chuẩn</option><option value="pro">Chuyên nghiệp</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="qty">Số lượng mã</label>
          <input id="qty" type="number" min={1} max={200} className="input" value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} />
        </div>
        <div>
          <label className="label" htmlFor="dur">Thời hạn (ngày, tính từ lần kích hoạt đầu)</label>
          <input id="dur" type="number" min={1} max={3650} className="input" disabled={plan === 'trial'} value={plan === 'trial' ? 7 : durationDays} onChange={(e) => setDuration(Number(e.target.value))} />
        </div>
        <div>
          <label className="label" htmlFor="dev">Số thiết bị tối đa</label>
          <input id="dev" type="number" min={1} max={50} className="input" disabled={plan === 'trial'} value={plan === 'trial' ? 1 : maxDevices} onChange={(e) => setMaxDevices(Number(e.target.value))} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="note">Ghi chú (tên khách hàng, trường...)</label>
          <input id="note" className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        </div>
        {err && <div className="sm:col-span-2"><Alert kind="error">{err}</Alert></div>}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Hủy</button>
          <button className="btn-primary" disabled={busy}>{busy && <Spinner />} Tạo mã</button>
        </div>
      </form>
    </Modal>
  );
}

function DetailModal({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [days, setDays] = useState(30);
  const [maxDevices, setMaxDevices] = useState(1);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await api<Detail>('GET', `/api/admin/licenses/${id}`);
      setD(r);
      setMaxDevices(r.license.maxDevices);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);

  const act = async (label: string, fn: () => Promise<unknown>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setErr(null);
    setMsg(null);
    try {
      await fn();
      setMsg(`${label}: thành công.`);
      await load();
      onChanged();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <Modal title={d ? `Mã …${d.license.keyHint} — ${planLabel[d.license.plan]}` : 'Chi tiết mã bản quyền'} onClose={onClose}>
      {!d ? (err ? <Alert kind="error">{err}</Alert> : <Spinner />) : (
        <div className="space-y-4 text-sm">
          <div className="grid gap-1 sm:grid-cols-2">
            <div>Trạng thái: {statusBadge(d.license)} {d.license.statusReason && <span className="text-slate-500">({d.license.statusReason})</span>}</div>
            <div>Chủ sở hữu: {d.owner ? `${d.owner.fullName} <${d.owner.email}>` : 'Chưa gắn tài khoản'}</div>
            <div>Kích hoạt: {fmtDate(d.license.activatedAt)}</div>
            <div>Hết hạn: {fmtDate(d.license.expiresAt)}</div>
            <div>Thời hạn: {d.license.durationDays} ngày</div>
            <div>Tạo lúc: {fmtDate(d.license.createdAt)}</div>
          </div>
          {msg && <Alert kind="success">{msg}</Alert>}
          {err && <Alert kind="error">{err}</Alert>}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200 p-3 dark:border-navy-800">
              <div className="label">Gia hạn</div>
              <div className="flex gap-2">
                <input type="number" min={1} max={3650} className="input" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Số ngày gia hạn" />
                <button className="btn-primary shrink-0" disabled={d.license.status === 'revoked'} onClick={() => void act('Gia hạn', () => api('POST', `/api/admin/licenses/${id}/extend`, { days }))}>+ ngày</button>
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-navy-800">
              <div className="label">Số thiết bị tối đa</div>
              <div className="flex gap-2">
                <input type="number" min={1} max={50} className="input" value={maxDevices} onChange={(e) => setMaxDevices(Number(e.target.value))} aria-label="Số thiết bị tối đa" />
                <button className="btn-ghost shrink-0" onClick={() => void act('Cập nhật chính sách', () => api('POST', `/api/admin/licenses/${id}/policy`, { maxDevices }))}>Lưu</button>
              </div>
            </div>
          </div>
          {d.license.status !== 'revoked' && (
            <div className="rounded-lg border border-slate-200 p-3 dark:border-navy-800">
              <div className="label">Khóa / thu hồi</div>
              <div className="flex flex-wrap gap-2">
                <input className="input max-w-sm" placeholder="Lý do (ghi vào nhật ký)" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Lý do" />
                {d.license.status === 'active' ? (
                  <button className="btn-ghost" onClick={() => void act('Tạm khóa', () => api('POST', `/api/admin/licenses/${id}/status`, { status: 'suspended', reason: reason || undefined }))}>Tạm khóa</button>
                ) : (
                  <button className="btn-ghost" onClick={() => void act('Mở khóa', () => api('POST', `/api/admin/licenses/${id}/status`, { status: 'active', reason: reason || undefined }))}>Mở khóa</button>
                )}
                <button className="btn-danger" onClick={() => void act('Thu hồi', () => api('POST', `/api/admin/licenses/${id}/status`, { status: 'revoked', reason: reason || undefined }), 'Thu hồi vĩnh viễn mã này? Không thể hoàn tác.')}>Thu hồi</button>
              </div>
              <p className="mt-2 text-xs text-slate-500">Thiết bị đang ngoại tuyến sẽ bị chặn ở lần kết nối kế tiếp, hoặc chậm nhất khi lease ngoại tuyến hết hạn.</p>
            </div>
          )}
          <div>
            <div className="label">Thiết bị đã kích hoạt</div>
            <table className="table">
              <thead><tr><th>Tên máy</th><th>ID</th><th>Phiên bản</th><th>Lần cuối</th><th>Trạng thái</th><th></th></tr></thead>
              <tbody>
                {d.devices.map((dev) => (
                  <tr key={dev.id}>
                    <td>{dev.name} <span className="text-xs text-slate-500">{dev.platform}</span></td>
                    <td className="font-mono text-xs">{dev.fingerprint.slice(0, 12)}</td>
                    <td>{dev.app_version}</td>
                    <td>{fmtDate(dev.last_seen_at)}</td>
                    <td><Badge tone={dev.status === 'active' ? 'green' : dev.status === 'blocked' ? 'red' : 'slate'}>{statusLabel[dev.status]}</Badge></td>
                    <td className="whitespace-nowrap">
                      {dev.status === 'active' && <button className="btn-ghost px-2 py-1 text-xs" onClick={() => void act('Gỡ thiết bị', () => api('POST', `/api/admin/licenses/${id}/devices/${dev.id}/release`), 'Gỡ thiết bị này để giải phóng chỗ (chuyển thiết bị)?')}>Gỡ (chuyển máy)</button>}
                      {dev.status !== 'blocked' ? (
                        <button className="btn-ghost ml-1 px-2 py-1 text-xs text-red-600" onClick={() => void act('Chặn thiết bị', () => api('POST', `/api/admin/licenses/${id}/devices/${dev.id}/block`), 'Chặn thiết bị này?')}>Chặn</button>
                      ) : (
                        <button className="btn-ghost ml-1 px-2 py-1 text-xs" onClick={() => void act('Bỏ chặn', () => api('POST', `/api/admin/licenses/${id}/devices/${dev.id}/unblock`))}>Bỏ chặn</button>
                      )}
                    </td>
                  </tr>
                ))}
                {d.devices.length === 0 && <tr><td colSpan={6} className="text-slate-500">Chưa có thiết bị.</td></tr>}
              </tbody>
            </table>
          </div>
          <div>
            <div className="label">Lịch sử sử dụng gần đây</div>
            <ul className="max-h-40 overflow-auto text-xs text-slate-600 dark:text-slate-300">
              {d.usage.map((u) => <li key={u.id}>{fmtDate(u.created_at)} — {u.kind}</li>)}
              {d.usage.length === 0 && <li>Chưa có.</li>}
            </ul>
          </div>
        </div>
      )}
    </Modal>
  );
}
