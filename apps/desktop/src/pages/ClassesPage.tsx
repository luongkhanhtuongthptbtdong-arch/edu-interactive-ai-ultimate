import { useCallback, useEffect, useState } from 'react';
import { Archive, ArchiveRestore, FileDown, KeyRound, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { SUBJECTS } from '@edu/ai-engine';
import { api, edu } from '../lib/bridge';
import { toCsv, type ClassInfo, type StudentInfo } from '../lib/live-types';
import { Alert, Badge, Modal, PageHeader, Spinner } from '../components/ui';

/** Quản lý lớp học và học sinh (dữ liệu lưu trên máy chủ để học sinh vào lớp trực tiếp bằng mã riêng). */
export function ClassesPage() {
  const [classes, setClasses] = useState<ClassInfo[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api<{ classes: ClassInfo[] }>('GET', '/api/classes');
      setClasses(r.classes);
      setError(null);
      setSelected((s) => s ?? r.classes[0]?.id ?? null);
    } catch (e) {
      setError((e as Error).message);
      setClasses([]);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const current = classes?.find((c) => c.id === selected) ?? null;
  return (
    <div>
      <PageHeader
        title="Quản lý lớp học và học sinh"
        subtitle="Danh sách lớp, học sinh và mã học sinh dùng để vào lớp học trực tiếp. Chỉ lưu họ tên và mã do hệ thống sinh."
        actions={<button className="btn-primary" onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> Thêm lớp</button>}
      />
      {error && <div className="mb-4"><Alert kind="error">{error}</Alert></div>}
      {!classes ? <Spinner /> : (
        <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
          <aside className="card p-2" aria-label="Danh sách lớp">
            {classes.length === 0 && <p className="p-3 text-sm text-slate-500">Chưa có lớp nào. Bấm “Thêm lớp” để bắt đầu.</p>}
            <ul className="space-y-1">
              {classes.map((c) => (
                <li key={c.id}>
                  <button
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${c.id === selected ? 'bg-navy-800 text-white dark:bg-gold-500 dark:text-navy-950' : 'hover:bg-slate-100 dark:hover:bg-navy-800'}`}
                    onClick={() => setSelected(c.id)}
                  >
                    <span className="min-w-0 flex-1 truncate font-semibold">{c.name}</span>
                    {c.archived && <Badge>Lưu trữ</Badge>}
                    <span className="text-xs opacity-75">{c.studentCount} HS</span>
                  </button>
                </li>
              ))}
            </ul>
          </aside>
          {current ? <ClassDetail key={current.id} cls={current} onChanged={load} onDeleted={() => { setSelected(null); void load(); }} /> : <div className="card text-sm text-slate-500">Chọn một lớp.</div>}
        </div>
      )}
      {creating && (
        <ClassForm
          title="Thêm lớp"
          onClose={() => setCreating(false)}
          onSave={async (v) => {
            const c = await api<ClassInfo>('POST', '/api/classes', v);
            setCreating(false);
            setSelected(c.id);
            await load();
          }}
        />
      )}
    </div>
  );
}

type ClassFormValue = { name: string; grade: number | null; subject: string | null; schoolYear: string | null };

function ClassForm({ title, initial, onSave, onClose }: { title: string; initial?: ClassFormValue; onSave: (v: ClassFormValue) => Promise<void>; onClose: () => void }) {
  const [v, setV] = useState<ClassFormValue>(initial ?? { name: '', grade: null, subject: null, schoolYear: defaultSchoolYear() });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={title} onClose={onClose}>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          try {
            await onSave({ ...v, name: v.name.trim() });
          } catch (x) {
            setErr((x as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="sm:col-span-2">
          <label className="label" htmlFor="cls-name">Tên lớp</label>
          <input id="cls-name" className="input" value={v.name} maxLength={80} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="VD: 10A1" />
        </div>
        <div>
          <label className="label" htmlFor="cls-grade">Khối</label>
          <select id="cls-grade" className="input" value={v.grade ?? ''} onChange={(e) => setV({ ...v, grade: e.target.value ? Number(e.target.value) : null })}>
            <option value="">—</option>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((g) => <option key={g} value={g}>Lớp {g}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="cls-subject">Môn</label>
          <select id="cls-subject" className="input" value={v.subject ?? ''} onChange={(e) => setV({ ...v, subject: e.target.value || null })}>
            <option value="">—</option>
            {SUBJECTS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="cls-year">Năm học</label>
          <input id="cls-year" className="input" value={v.schoolYear ?? ''} maxLength={20} onChange={(e) => setV({ ...v, schoolYear: e.target.value || null })} />
        </div>
        {err && <div className="sm:col-span-2"><Alert kind="error">{err}</Alert></div>}
        <div className="sm:col-span-2"><button className="btn-primary" disabled={busy || !v.name.trim()}>Lưu</button></div>
      </form>
    </Modal>
  );
}

function defaultSchoolYear() {
  const d = new Date();
  const y = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1;
  return `${y}-${y + 1}`;
}

function ClassDetail({ cls, onChanged, onDeleted }: { cls: ClassInfo; onChanged: () => Promise<void>; onDeleted: () => void }) {
  const [students, setStudents] = useState<StudentInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [bulk, setBulk] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(async () => {
    try {
      setStudents((await api<{ students: StudentInfo[] }>('GET', `/api/classes/${cls.id}/students`)).students);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [cls.id]);
  useEffect(() => {
    void load();
  }, [load]);

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setError(null);
    setMsg(null);
    try {
      await fn();
      if (ok) setMsg(ok);
      await load();
      await onChanged();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const exportCodes = async () => {
    if (!students) return;
    const csv = toCsv([['STT', 'Họ và tên', 'Mã học sinh', 'Lớp'], ...students.map((s, i) => [i + 1, s.fullName, s.studentCode, cls.name])]);
    const r = await edu().saveExport('csv', `ma-hoc-sinh-${cls.name}`, csv);
    if (r.ok && r.data) setMsg(`Đã lưu: ${r.data}`);
    else if (!r.ok) setError(r.error.message);
  };

  return (
    <section className="card space-y-4" aria-label={`Lớp ${cls.name}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Users className="h-5 w-5 text-navy-700 dark:text-gold-400" />
        <h2 className="text-xl font-bold">{cls.name}</h2>
        {cls.grade && <Badge tone="navy">Khối {cls.grade}</Badge>}
        {cls.subject && <Badge tone="gold">{cls.subject}</Badge>}
        {cls.schoolYear && <Badge>{cls.schoolYear}</Badge>}
        <div className="ml-auto flex flex-wrap gap-2">
          <button className="btn-ghost" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> Sửa</button>
          <button className="btn-ghost" onClick={() => void run(() => api('PATCH', `/api/classes/${cls.id}`, { archived: !cls.archived }), cls.archived ? 'Đã khôi phục lớp.' : 'Đã chuyển lớp vào lưu trữ.')}>
            {cls.archived ? <><ArchiveRestore className="h-4 w-4" /> Khôi phục</> : <><Archive className="h-4 w-4" /> Lưu trữ</>}
          </button>
          <button className="btn-danger" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" /> Xóa lớp</button>
        </div>
      </div>
      {error && <Alert kind="error">{error}</Alert>}
      {msg && <Alert kind="success">{msg}</Alert>}

      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); const n = name.trim(); if (n) void run(() => api('POST', `/api/classes/${cls.id}/students`, { fullName: n }).then(() => setName(''))); }}>
        <input className="input max-w-sm" aria-label="Họ tên học sinh mới" placeholder="Họ và tên học sinh" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
        <button className="btn-primary" disabled={!name.trim()}><Plus className="h-4 w-4" /> Thêm học sinh</button>
        <button type="button" className="btn-ghost" onClick={() => setBulk(true)}>Dán danh sách…</button>
        <button type="button" className="btn-ghost" disabled={!students?.length} onClick={() => void exportCodes()}><FileDown className="h-4 w-4" /> Xuất mã học sinh (CSV)</button>
      </form>

      <Alert>
        Mỗi học sinh có <b>mã học sinh</b> riêng để vào phiên “theo danh sách lớp”. Hãy phát mã riêng cho từng em (không công khai cả danh sách).
        Nếu mã bị lộ, bấm <KeyRound className="inline h-3.5 w-3.5" /> để cấp mã mới.
      </Alert>

      {!students ? <Spinner /> : students.length === 0 ? <p className="text-sm text-slate-500">Lớp chưa có học sinh.</p> : (
        <table className="table">
          <thead><tr><th className="w-12">STT</th><th>Họ và tên</th><th>Mã học sinh</th><th className="w-40" /></tr></thead>
          <tbody>
            {students.map((s, i) => (
              <StudentRow key={s.id} index={i} s={s}
                onRename={(fullName) => run(() => api('PATCH', `/api/classes/${cls.id}/students/${s.id}`, { fullName }))}
                onRegen={() => run(() => api('PATCH', `/api/classes/${cls.id}/students/${s.id}`, { regenerateCode: true }), `Đã cấp mã mới cho ${s.fullName}.`)}
                onDelete={() => run(() => api('DELETE', `/api/classes/${cls.id}/students/${s.id}`), `Đã xóa ${s.fullName} và toàn bộ bài làm của em.`)}
              />
            ))}
          </tbody>
        </table>
      )}

      {bulk && (
        <BulkModal
          onClose={() => setBulk(false)}
          onSave={async (text) => {
            const r = await api<{ students: StudentInfo[] }>('POST', `/api/classes/${cls.id}/students/bulk`, { names: [text] });
            setBulk(false);
            await run(async () => undefined, `Đã thêm ${r.students.length} học sinh.`);
          }}
        />
      )}
      {editing && (
        <ClassForm
          title="Sửa thông tin lớp"
          initial={{ name: cls.name, grade: cls.grade, subject: cls.subject, schoolYear: cls.schoolYear }}
          onClose={() => setEditing(false)}
          onSave={async (v) => {
            await api('PATCH', `/api/classes/${cls.id}`, v);
            setEditing(false);
            await onChanged();
          }}
        />
      )}
      {confirmDelete && (
        <Modal title={`Xóa lớp ${cls.name}?`} onClose={() => setConfirmDelete(false)}>
          <div className="space-y-3">
            <Alert kind="warn">Xóa vĩnh viễn danh sách {cls.studentCount} học sinh và mọi bài làm gắn với các em. Các phiên học của lớp vẫn còn nhưng không còn liên kết lớp. Không thể hoàn tác.</Alert>
            <button className="btn-danger" onClick={async () => { setConfirmDelete(false); try { await api('DELETE', `/api/classes/${cls.id}`); onDeleted(); } catch (e) { setError((e as Error).message); } }}>Xóa vĩnh viễn</button>
          </div>
        </Modal>
      )}
    </section>
  );
}

function StudentRow({ index, s, onRename, onRegen, onDelete }: { index: number; s: StudentInfo; onRename: (n: string) => Promise<void>; onRegen: () => Promise<void>; onDelete: () => Promise<void> }) {
  const [edit, setEdit] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  return (
    <tr>
      <td>{index + 1}</td>
      <td>
        {edit === null ? s.fullName : (
          <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); if (edit.trim()) void onRename(edit.trim()).then(() => setEdit(null)); }}>
            <input className="input py-1" aria-label="Sửa họ tên" value={edit} maxLength={100} onChange={(e) => setEdit(e.target.value)} autoFocus />
            <button className="btn-primary px-2 py-1">Lưu</button>
            <button type="button" className="btn-ghost px-2 py-1" onClick={() => setEdit(null)}>Hủy</button>
          </form>
        )}
      </td>
      <td><code className="rounded bg-navy-50 px-2 py-0.5 font-mono font-bold tracking-widest text-navy-800 dark:bg-navy-950 dark:text-gold-400">{s.studentCode}</code></td>
      <td className="text-right">
        {confirm ? (
          <span className="inline-flex gap-1">
            <button className="btn-danger px-2 py-1" onClick={() => void onDelete()}>Xóa</button>
            <button className="btn-ghost px-2 py-1" onClick={() => setConfirm(false)}>Hủy</button>
          </span>
        ) : (
          <span className="inline-flex gap-1">
            <button className="btn-ghost px-2 py-1" title="Sửa tên" aria-label={`Sửa tên ${s.fullName}`} onClick={() => setEdit(s.fullName)}><Pencil className="h-4 w-4" /></button>
            <button className="btn-ghost px-2 py-1" title="Cấp mã mới" aria-label={`Cấp mã mới cho ${s.fullName}`} onClick={() => void onRegen()}><KeyRound className="h-4 w-4" /></button>
            <button className="btn-ghost px-2 py-1" title="Xóa học sinh" aria-label={`Xóa ${s.fullName}`} onClick={() => setConfirm(true)}><Trash2 className="h-4 w-4" /></button>
          </span>
        )}
      </td>
    </tr>
  );
}

function BulkModal({ onSave, onClose }: { onSave: (text: string) => Promise<void>; onClose: () => void }) {
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const count = text.split(/\r?\n/).filter((l) => l.trim()).length;
  return (
    <Modal title="Dán danh sách học sinh" onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm text-slate-500">Mỗi dòng một học sinh. Có thể dán trực tiếp cột từ Excel/Word; số thứ tự đầu dòng (“1.”, “2)”) và các cột phụ sau dấu Tab sẽ được bỏ qua. Tối đa 100 học sinh/lớp.</p>
        <textarea className="input min-h-60 font-mono" aria-label="Danh sách học sinh" value={text} onChange={(e) => setText(e.target.value)} placeholder={'1. Nguyễn Văn An\n2. Trần Thị Bình'} />
        {err && <Alert kind="error">{err}</Alert>}
        <button
          className="btn-primary"
          disabled={busy || count === 0}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              await onSave(text);
            } catch (e) {
              setErr((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Thêm {count} học sinh
        </button>
      </div>
    </Modal>
  );
}
