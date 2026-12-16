import { useCallback, useEffect, useState } from 'react';
import { Download, Pencil, Plus, Sparkles, Trash2, Upload } from 'lucide-react';
import {
  LEVEL_LABELS, QUESTION_LEVELS, QUESTION_TYPES, SUBJECTS, TYPE_LABELS, type Question, type QuestionLevel, type QuestionType,
} from '@edu/ai-engine';
import { api, edu, local, type BankItem, type ExtractedDoc } from '../lib/bridge';
import { Alert, Badge, Modal, PageHeader, Spinner } from '../components/ui';
import { QuestionView } from '../components/QuestionView';
import { MathText } from '../components/MathText';
import { QuestionEditor } from '../components/QuestionEditor';
import { SourceDocPicker } from '../components/SourceDocPicker';
import { useAiStatus } from './AiSettingsPage';

interface Issue { index: number; severity: 'error' | 'warning'; message: string }

export function QuestionBankPage() {
  const [tab, setTab] = useState<'bank' | 'ai'>('bank');
  return (
    <div>
      <PageHeader title="Ngân hàng câu hỏi" subtitle="Lưu trên máy theo môn, lớp, chương, bài — dùng được khi ngoại tuyến." />
      <div role="tablist" className="mb-4 flex gap-1 border-b border-slate-200 dark:border-navy-800">
        {([['bank', 'Ngân hàng'], ['ai', 'Tạo câu hỏi bằng AI']] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${tab === id ? 'border-gold-500' : 'border-transparent text-slate-500'}`}>{label}</button>
        ))}
      </div>
      {tab === 'bank' ? <BankTab /> : <AiTab onSaved={() => setTab('bank')} />}
    </div>
  );
}

function BankTab() {
  const [items, setItems] = useState<BankItem[] | null>(null);
  const [filter, setFilter] = useState<{ subject?: string; grade?: number; chapter?: string; level?: string; type?: string; q?: string }>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [editing, setEditing] = useState<BankItem | 'new' | null>(null);
  const [meta, setMeta] = useState({ subject: 'Toán', grade: 10, chapter: '', lesson: '', tags: '' });

  const load = useCallback(async () => {
    try {
      const clean = Object.fromEntries(Object.entries(filter).filter(([, v]) => v !== '' && v !== undefined));
      setItems(await local(edu().questions.list(clean)));
      setSelected(new Set());
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [filter]);
  useEffect(() => {
    void load();
  }, [load]);

  const del = async () => {
    if (!window.confirm(`Xóa ${selected.size} câu hỏi đã chọn?`)) return;
    await local(edu().questions.delete([...selected])).catch((e: Error) => setErr(e.message));
    await load();
  };
  const exportFile = async () => {
    try {
      const r = await local(edu().questions.exportFile(filter));
      if (r) setMsg(`Đã xuất ${r.count} câu hỏi ra ${r.path}`);
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const importFile = async () => {
    try {
      const r = await local(edu().questions.importFile());
      if (r) setMsg(`Đã nhập ${r.imported} câu hỏi${r.errors.length ? `, bỏ qua ${r.errors.length} câu lỗi (vd. mục ${r.errors[0]!.index + 1}: ${r.errors[0]!.message})` : ''}.`);
      await load();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const saveEdited = async (q: Question) => {
    try {
      const base = editing && editing !== 'new' ? editing : { ...meta, source: 'manual' };
      await local(edu().questions.save([{ id: editing !== 'new' ? editing?.id : undefined, subject: base.subject, grade: base.grade, chapter: base.chapter, lesson: base.lesson, tags: base.tags, source: base.source, question: q }]));
      setEditing(null);
      setMsg('Đã lưu câu hỏi.');
      await load();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <select className="input w-44" value={filter.subject ?? ''} onChange={(e) => setFilter({ ...filter, subject: e.target.value || undefined })} aria-label="Lọc môn"><option value="">Mọi môn</option>{SUBJECTS.map((s) => <option key={s}>{s}</option>)}</select>
        <select className="input w-24" value={filter.grade ?? ''} onChange={(e) => setFilter({ ...filter, grade: e.target.value ? Number(e.target.value) : undefined })} aria-label="Lọc lớp"><option value="">Lớp</option>{Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</select>
        <input className="input w-40" placeholder="Chương" value={filter.chapter ?? ''} onChange={(e) => setFilter({ ...filter, chapter: e.target.value || undefined })} aria-label="Lọc chương" />
        <select className="input w-36" value={filter.level ?? ''} onChange={(e) => setFilter({ ...filter, level: e.target.value || undefined })} aria-label="Lọc mức độ"><option value="">Mọi mức độ</option>{QUESTION_LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABELS[l]}</option>)}</select>
        <select className="input w-48" value={filter.type ?? ''} onChange={(e) => setFilter({ ...filter, type: e.target.value || undefined })} aria-label="Lọc dạng"><option value="">Mọi dạng</option>{QUESTION_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}</select>
        <input className="input w-48" placeholder="Tìm nội dung, thẻ…" value={filter.q ?? ''} onChange={(e) => setFilter({ ...filter, q: e.target.value || undefined })} aria-label="Tìm câu hỏi" />
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn-accent" onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> Thêm câu hỏi</button>
        <button className="btn-ghost" onClick={() => void importFile()}><Upload className="h-4 w-4" /> Nhập JSON</button>
        <button className="btn-ghost" onClick={() => void exportFile()} disabled={!items?.length}><Download className="h-4 w-4" /> Xuất JSON</button>
        <button className="btn-ghost text-red-600" disabled={!selected.size} onClick={() => void del()}><Trash2 className="h-4 w-4" /> Xóa đã chọn ({selected.size})</button>
      </div>
      {err && <Alert kind="error">{err}</Alert>}
      {msg && <Alert kind="success">{msg}</Alert>}
      {!items ? <Spinner /> : items.length === 0 ? <div className="card text-sm text-slate-500">Chưa có câu hỏi phù hợp.</div> : (
        <div className="space-y-2">
          <div className="text-sm text-slate-500">{items.length} câu hỏi</div>
          {items.map((it, i) => (
            <div key={it.id} className="card flex gap-3 p-4">
              <input type="checkbox" className="mt-1" checked={selected.has(it.id)} aria-label={`Chọn câu ${i + 1}`}
                onChange={(e) => { const s = new Set(selected); if (e.target.checked) s.add(it.id); else s.delete(it.id); setSelected(s); }} />
              <div className="min-w-0 flex-1">
                <div className="mb-1 text-xs text-slate-500">{it.subject} {it.grade}{it.chapter ? ` · ${it.chapter}` : ''}{it.lesson ? ` · ${it.lesson}` : ''} · nguồn: {it.source}{it.tags ? ` · #${it.tags}` : ''}</div>
                <QuestionView q={it.question} />
              </div>
              <button className="btn-ghost h-fit px-2 py-1" onClick={() => setEditing(it)} aria-label="Sửa"><Pencil className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
      )}
      {editing && (
        <Modal title={editing === 'new' ? 'Thêm câu hỏi' : 'Sửa câu hỏi'} onClose={() => setEditing(null)}>
          {editing === 'new' && (
            <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
              <select className="input" value={meta.subject} onChange={(e) => setMeta({ ...meta, subject: e.target.value })} aria-label="Môn">{SUBJECTS.map((s) => <option key={s}>{s}</option>)}</select>
              <select className="input" value={meta.grade} onChange={(e) => setMeta({ ...meta, grade: Number(e.target.value) })} aria-label="Lớp">{Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>Lớp {i + 1}</option>)}</select>
              <input className="input" placeholder="Chương" value={meta.chapter} onChange={(e) => setMeta({ ...meta, chapter: e.target.value })} aria-label="Chương" />
              <input className="input" placeholder="Bài" value={meta.lesson} onChange={(e) => setMeta({ ...meta, lesson: e.target.value })} aria-label="Bài" />
              <input className="input" placeholder="Thẻ" value={meta.tags} onChange={(e) => setMeta({ ...meta, tags: e.target.value })} aria-label="Thẻ" />
            </div>
          )}
          <QuestionEditor initial={editing === 'new' ? undefined : editing.question} onSave={(q) => void saveEdited(q)} onCancel={() => setEditing(null)} />
        </Modal>
      )}
    </div>
  );
}

type Row = { type: QuestionType; level: QuestionLevel; count: number };

function AiTab({ onSaved }: { onSaved: () => void }) {
  const { status } = useAiStatus();
  const [subject, setSubject] = useState('Toán');
  const [grade, setGrade] = useState(10);
  const [topic, setTopic] = useState('');
  const [chapter, setChapter] = useState('');
  const [lesson, setLesson] = useState('');
  const [requirements, setRequirements] = useState('');
  const [verify, setVerify] = useState(true);
  const [doc, setDoc] = useState<ExtractedDoc | null>(null);
  const [rows, setRows] = useState<Row[]>([{ type: 'mcq', level: 'nhan_biet', count: 4 }, { type: 'mcq', level: 'thong_hieu', count: 3 }, { type: 'true_false', level: 'van_dung', count: 1 }]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<{ questions: Question[]; issues: Issue[]; verification: string; meta: { provider: string; model: string } } | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());

  const total = rows.reduce((s, r) => s + r.count, 0);
  const generate = async () => {
    setBusy(true);
    setErr(null);
    setResult(null);
    try {
      const r = await api<NonNullable<typeof result>>('POST', '/api/ai/questions', { subject, grade, topic, distribution: rows, requirements: requirements || undefined, sourceText: doc?.text, verify });
      setResult(r);
      const bad = new Set(r.issues.filter((i) => i.severity === 'error').map((i) => i.index));
      setPicked(new Set(r.questions.map((_, i) => i).filter((i) => !bad.has(i))));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    if (!result) return;
    try {
      await local(edu().questions.save([...picked].sort((a, b) => a - b).map((i) => ({ subject, grade, chapter, lesson: lesson || topic, source: 'ai', question: result.questions[i] }))));
      onSaved();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
      <div className="card space-y-3">
        {status && !status.ready && <Alert kind="warn">{status.message}</Alert>}
        <div className="grid grid-cols-3 gap-2">
          <select className="input col-span-2" value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Môn học">{SUBJECTS.map((s) => <option key={s}>{s}</option>)}</select>
          <select className="input" value={grade} onChange={(e) => setGrade(Number(e.target.value))} aria-label="Lớp">{Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>Lớp {i + 1}</option>)}</select>
        </div>
        <div><label className="label" htmlFor="qtopic">Nội dung / chủ đề</label><input id="qtopic" className="input" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="VD: Phương trình bậc hai một ẩn" /></div>
        <div className="grid grid-cols-2 gap-2">
          <input className="input" placeholder="Chương (để lưu)" value={chapter} onChange={(e) => setChapter(e.target.value)} aria-label="Chương" />
          <input className="input" placeholder="Bài (để lưu)" value={lesson} onChange={(e) => setLesson(e.target.value)} aria-label="Bài" />
        </div>
        <div>
          <div className="label">Phân bổ số câu ({total}/40)</div>
          {rows.map((r, i) => (
            <div key={i} className="mb-1 grid grid-cols-[1fr_1fr_3.5rem_2.25rem] gap-1">
              <select className="input min-w-0 px-2 text-xs" value={r.type} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, type: e.target.value as QuestionType } : x)))} aria-label={`Dạng dòng ${i + 1}`}>{QUESTION_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}</select>
              <select className="input min-w-0 px-2 text-xs" value={r.level} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, level: e.target.value as QuestionLevel } : x)))} aria-label={`Mức độ dòng ${i + 1}`}>{QUESTION_LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABELS[l]}</option>)}</select>
              <input type="number" min={1} max={20} className="input px-2" value={r.count} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, count: Number(e.target.value) } : x)))} aria-label={`Số câu dòng ${i + 1}`} />
              <button className="btn-ghost px-2" disabled={rows.length <= 1} onClick={() => setRows(rows.filter((_, k) => k !== i))} aria-label="Bỏ dòng"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
          <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setRows([...rows, { type: 'short_answer', level: 'van_dung', count: 1 }])}><Plus className="h-3 w-3" /> Thêm dòng</button>
        </div>
        <textarea className="input h-16" placeholder="Yêu cầu thêm (bối cảnh thực tế, tránh dạng…)" value={requirements} onChange={(e) => setRequirements(e.target.value)} aria-label="Yêu cầu thêm" />
        <SourceDocPicker value={doc} onChange={setDoc} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={verify} onChange={(e) => setVerify(e.target.checked)} /> Kiểm chứng đáp án bằng lượt giải độc lập (tốn thêm 1 lượt AI)</label>
        {total > 40 && <Alert kind="error">Tối đa 40 câu mỗi lần.</Alert>}
        <button className="btn-accent w-full" disabled={busy || !status?.ready || topic.trim().length < 2 || total > 40} onClick={() => void generate()}><Sparkles className="h-4 w-4" /> Tạo câu hỏi</button>
      </div>
      <div className="card min-h-[300px] space-y-3">
        {busy && <div className="flex items-center gap-2 text-sm"><Spinner /> AI đang tạo và kiểm tra câu hỏi…</div>}
        {err && <Alert kind="error">{err}</Alert>}
        {!result && !busy && <p className="text-sm text-slate-500">Kết quả sẽ hiện ở đây. Mọi câu hỏi đều được kiểm tra tự động (cấu trúc đáp án, trùng lặp, LaTeX) và có thể kiểm chứng bằng lượt giải độc lập.</p>}
        {result && (
          <>
            <Alert kind="info">Tạo bằng {result.meta.provider}/{result.meta.model}. Kiểm chứng: {result.verification === 'done' ? 'đã thực hiện' : result.verification === 'failed' ? 'không thực hiện được' : 'bỏ qua'}. Câu có lỗi được bỏ chọn sẵn — giáo viên cần xem lại trước khi dùng.</Alert>
            {result.questions.map((q, i) => {
              const iss = result.issues.filter((x) => x.index === i);
              return (
                <div key={i} className={`flex gap-3 rounded-xl border p-3 ${iss.some((x) => x.severity === 'error') ? 'border-red-300 dark:border-red-900' : 'border-slate-200 dark:border-navy-800'}`}>
                  <input type="checkbox" className="mt-1" checked={picked.has(i)} aria-label={`Chọn câu ${i + 1}`} onChange={(e) => { const s = new Set(picked); if (e.target.checked) s.add(i); else s.delete(i); setPicked(s); }} />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 text-xs font-semibold text-slate-500">Câu {i + 1}</div>
                    <QuestionView q={q} />
                    {iss.map((x, k) => <div key={k} className="mt-1"><Badge tone={x.severity === 'error' ? 'red' : 'amber'}>{x.severity === 'error' ? 'Lỗi' : 'Lưu ý'}</Badge> <span className="text-xs"><MathText text={x.message} /></span></div>)}
                  </div>
                </div>
              );
            })}
            <button className="btn-primary" disabled={!picked.size} onClick={() => void save()}>Lưu {picked.size} câu vào ngân hàng</button>
          </>
        )}
      </div>
    </div>
  );
}
