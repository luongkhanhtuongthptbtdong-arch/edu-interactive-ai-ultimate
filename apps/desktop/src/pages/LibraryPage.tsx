import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, ExternalLink, FileText, FolderOpen, Image, Music, Package, Pencil, Plus, ScanLine, Search, Trash2, Video } from 'lucide-react';
import { edu, local, type LibraryItem, type LibraryKind, type LibraryMeta } from '../lib/bridge';
import { Alert, Badge, Modal, PageHeader, Spinner } from '../components/ui';

const KIND_LABEL: Record<LibraryKind, string> = { document: 'Tài liệu', image: 'Ảnh', video: 'Video', audio: 'Âm thanh', other: 'Khác' };
const KIND_ICON: Record<LibraryKind, typeof FileText> = { document: FileText, image: Image, video: Video, audio: Music, other: Package };
const SUBJECTS = ['Toán', 'Ngữ văn', 'Tiếng Anh', 'Vật lí', 'Hóa học', 'Sinh học', 'Lịch sử', 'Địa lí', 'Tin học', 'GDKT&PL', 'Công nghệ', 'Khoa học tự nhiên', 'Lịch sử và Địa lí', 'Khác'];

export const fmtSize = (n: number) => (n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`);

const TEXT_LABEL: Record<LibraryItem['textSource'], [string, 'green' | 'navy' | 'amber' | 'slate']> = {
  extract: ['Đã đọc chữ', 'green'],
  ocr: ['Đã OCR', 'navy'],
  manual: ['Chữ do GV nhập', 'navy'],
  none: ['Chưa có chữ', 'slate'],
};

export function LibraryPage() {
  const nav = useNavigate();
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<LibraryKind | ''>('');
  const [subject, setSubject] = useState('');
  const [grade, setGrade] = useState('');
  const [subjects, setSubjects] = useState<string[]>([]);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success' | 'warn'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<LibraryItem | null>(null);
  const [viewing, setViewing] = useState<(LibraryItem & { text: string }) | null>(null);
  const [confirmDel, setConfirmDel] = useState<LibraryItem | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, facets] = await Promise.all([
        local(edu().library.list({ q: q || undefined, kind: kind || undefined, subject: subject || undefined, grade: grade ? Number(grade) : undefined })),
        local(edu().library.facets()),
      ]);
      setItems(list);
      setSubjects(facets.subjects);
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    }
  }, [q, kind, subject, grade]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 200);
    return () => clearTimeout(t);
  }, [load]);

  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    setMsg(null);
    try {
      await fn();
      if (ok) setMsg({ kind: 'success', text: ok });
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    }
  };

  const add = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await local(edu().library.importFiles({ subject: subject || undefined, grade: grade ? Number(grade) : null }));
      if (!r) return;
      const parts = [`Đã thêm ${r.added.length} học liệu.`];
      if (r.skipped.length) parts.push(`Bỏ qua ${r.skipped.length}: ${r.skipped.map((s) => `${s.fileName} (${s.reason})`).join('; ')}`);
      setMsg({ kind: r.skipped.length ? 'warn' : 'success', text: parts.join(' ') });
      await load();
    } catch (e) {
      setMsg({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Thư viện học liệu"
        subtitle="Lưu trên máy (dùng được khi ngoại tuyến). Tìm theo tên, thẻ và nội dung chữ trong tài liệu — không cần gõ dấu."
        actions={
          <button className="btn-primary" onClick={() => void add()} disabled={busy}>
            {busy ? <Spinner /> : <Plus className="h-4 w-4" />} Thêm học liệu
          </button>
        }
      />
      <div className="card mb-4 grid grid-cols-1 gap-3 md:grid-cols-[2fr_1fr_1fr_1fr]">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input className="input pl-9" placeholder="Từ khóa (vd: tam giac vuong)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm kiếm học liệu" />
        </div>
        <select className="input" value={kind} onChange={(e) => setKind(e.target.value as LibraryKind | '')} aria-label="Loại học liệu">
          <option value="">Mọi loại</option>
          {Object.entries(KIND_LABEL).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <select className="input" value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Môn học">
          <option value="">Mọi môn</option>
          {[...new Set([...subjects, ...SUBJECTS])].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select className="input" value={grade} onChange={(e) => setGrade(e.target.value)} aria-label="Lớp">
          <option value="">Mọi lớp</option>
          {Array.from({ length: 12 }, (_, i) => (
            <option key={i + 1} value={i + 1}>Lớp {i + 1}</option>
          ))}
        </select>
      </div>
      {msg && <div className="mb-4"><Alert kind={msg.kind}>{msg.text}</Alert></div>}
      {!items ? (
        <Spinner />
      ) : items.length === 0 ? (
        <div className="card text-sm text-slate-500">
          {q || kind || subject || grade ? 'Không tìm thấy học liệu phù hợp.' : 'Thư viện trống. Bấm "Thêm học liệu" để chọn tài liệu (PDF, Word, PowerPoint…), ảnh, video hoặc âm thanh.'}
        </div>
      ) : (
        <div className="space-y-2" aria-label="Danh sách học liệu">
          {items.map((it) => {
            const Icon = KIND_ICON[it.kind];
            const [tl, tt] = TEXT_LABEL[it.textSource];
            return (
              <div key={it.id} className="card flex items-start gap-3 py-3" data-testid="library-item">
                <Icon className="mt-1 h-5 w-5 shrink-0 text-navy-600 dark:text-gold-400" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{it.title}</span>
                    <Badge>{KIND_LABEL[it.kind]}</Badge>
                    {it.subject && <Badge tone="navy">{it.subject}</Badge>}
                    {it.grade && <Badge tone="gold">Lớp {it.grade}</Badge>}
                    <Badge tone={tt}>{tl}</Badge>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {it.fileName} · {fmtSize(it.size)}
                    {it.topic ? ` · ${it.topic}` : ''}
                    {it.tags ? ` · Thẻ: ${it.tags}` : ''}
                  </div>
                  {it.snippet && <div className="mt-1 text-sm text-slate-600 italic dark:text-slate-300">{it.snippet}</div>}
                  {it.textInfo && <div className="mt-1 text-xs text-amber-700 dark:text-amber-300">{it.textInfo}</div>}
                </div>
                <div className="flex shrink-0 flex-wrap justify-end gap-1">
                  <button className="btn-ghost px-2 py-1 text-xs" onClick={() => void act(() => local(edu().library.open(it.id)))} title="Mở bằng ứng dụng mặc định">
                    <ExternalLink className="h-4 w-4" /> Mở
                  </button>
                  {it.kind === 'image' && (
                    <button className="btn-ghost px-2 py-1 text-xs" onClick={() => nav(`/scan?lib=${it.id}`)} title="Nhận dạng chữ / đọc đề bằng AI">
                      <ScanLine className="h-4 w-4" /> Quét
                    </button>
                  )}
                  <button className="btn-ghost px-2 py-1 text-xs" onClick={() => void act(async () => setViewing(await local(edu().library.get(it.id))))} aria-label={`Nội dung chữ ${it.title}`}>
                    <FileText className="h-4 w-4" />
                  </button>
                  <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setEditing(it)} aria-label={`Sửa ${it.title}`}>
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button className="btn-ghost px-2 py-1 text-xs" onClick={() => void act(() => local(edu().library.reveal(it.id)))} aria-label="Mở thư mục chứa tệp">
                    <FolderOpen className="h-4 w-4" />
                  </button>
                  <button className="btn-ghost px-2 py-1 text-xs" onClick={() => void act(async () => { const p = await local(edu().library.saveCopy(it.id)); if (p) setMsg({ kind: 'success', text: `Đã lưu bản sao: ${p}` }); })} aria-label="Lưu bản sao">
                    <Copy className="h-4 w-4" />
                  </button>
                  <button className="btn-ghost px-2 py-1 text-xs text-red-600" onClick={() => setConfirmDel(it)} aria-label={`Xóa ${it.title}`}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <MetaEditor
          item={editing}
          subjects={[...new Set([...subjects, ...SUBJECTS])]}
          onClose={() => setEditing(null)}
          onSave={(m) =>
            void act(async () => {
              await local(edu().library.update(editing.id, m));
              setEditing(null);
              await load();
            }, 'Đã lưu thông tin học liệu.')
          }
        />
      )}
      {viewing && (
        <TextViewer
          item={viewing}
          onClose={() => setViewing(null)}
          onSave={(t) =>
            void act(async () => {
              await local(edu().library.setText(viewing.id, t));
              setViewing(null);
              await load();
            }, 'Đã lưu nội dung chữ.')
          }
        />
      )}
      {confirmDel && (
        <Modal title="Xóa học liệu" onClose={() => setConfirmDel(null)}>
          <p className="mb-4 text-sm">
            Xóa "<b>{confirmDel.title}</b>" khỏi thư viện? Tệp bản sao trong thư viện sẽ bị xóa (tệp gốc bạn đã chọn khi thêm vẫn giữ nguyên).
          </p>
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setConfirmDel(null)}>Hủy</button>
            <button
              className="btn-danger"
              onClick={() =>
                void act(async () => {
                  await local(edu().library.delete(confirmDel.id));
                  setConfirmDel(null);
                  await load();
                }, 'Đã xóa học liệu.')
              }
            >
              Xóa
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function MetaEditor({ item, subjects, onClose, onSave }: { item: LibraryItem; subjects: string[]; onClose: () => void; onSave: (m: LibraryMeta) => void }) {
  const [m, setM] = useState<LibraryMeta>({ title: item.title, subject: item.subject, grade: item.grade, topic: item.topic, tags: item.tags, note: item.note });
  return (
    <Modal title="Thông tin học liệu" onClose={onClose}>
      <form
        className="grid grid-cols-2 gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(m);
        }}
      >
        <div className="col-span-2">
          <label className="label" htmlFor="lt">Tiêu đề</label>
          <input id="lt" className="input" required maxLength={300} value={m.title} onChange={(e) => setM({ ...m, title: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="ls">Môn</label>
          <select id="ls" className="input" value={m.subject} onChange={(e) => setM({ ...m, subject: e.target.value })}>
            <option value="">—</option>
            {subjects.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="lg">Lớp</label>
          <select id="lg" className="input" value={m.grade ?? ''} onChange={(e) => setM({ ...m, grade: e.target.value ? Number(e.target.value) : null })}>
            <option value="">—</option>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i + 1} value={i + 1}>Lớp {i + 1}</option>
            ))}
          </select>
        </div>
        <div className="col-span-2">
          <label className="label" htmlFor="lp">Chủ đề / bài</label>
          <input id="lp" className="input" maxLength={300} value={m.topic} onChange={(e) => setM({ ...m, topic: e.target.value })} />
        </div>
        <div className="col-span-2">
          <label className="label" htmlFor="lk">Thẻ (phân tách bằng dấu phẩy)</label>
          <input id="lk" className="input" maxLength={500} value={m.tags} onChange={(e) => setM({ ...m, tags: e.target.value })} />
        </div>
        <div className="col-span-2">
          <label className="label" htmlFor="ln">Ghi chú</label>
          <textarea id="ln" className="input min-h-20" maxLength={2000} value={m.note} onChange={(e) => setM({ ...m, note: e.target.value })} />
        </div>
        <div className="col-span-2 flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Hủy</button>
          <button className="btn-primary">Lưu</button>
        </div>
      </form>
    </Modal>
  );
}

function TextViewer({ item, onClose, onSave }: { item: LibraryItem & { text: string }; onClose: () => void; onSave: (t: string) => void }) {
  const [t, setT] = useState(item.text);
  return (
    <Modal title={`Nội dung chữ — ${item.title}`} onClose={onClose}>
      <p className="mb-2 text-xs text-slate-500">
        Dùng để tìm kiếm và làm tài liệu nguồn cho AI. Có thể sửa lỗi nhận dạng rồi lưu. {item.textChars.toLocaleString('vi-VN')} ký tự.
      </p>
      <textarea className="input min-h-80 font-mono text-xs" value={t} onChange={(e) => setT(e.target.value)} aria-label="Nội dung chữ" maxLength={200_000} />
      <div className="mt-3 flex justify-end gap-2">
        <button className="btn-ghost" onClick={onClose}>Đóng</button>
        <button className="btn-primary" onClick={() => onSave(t)} disabled={t === item.text}>Lưu nội dung</button>
      </div>
    </Modal>
  );
}
