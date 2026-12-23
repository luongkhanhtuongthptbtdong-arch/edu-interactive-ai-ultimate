import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { FilePlus2, Save, Sparkles, Trash2, Wand2 } from 'lucide-react';
import { SUBJECTS, type LessonPlan } from '@edu/ai-engine';
import { api, edu, local, type ExtractedDoc } from '../lib/bridge';
import { Alert, PageHeader, Spinner } from '../components/ui';
import { LessonPlanView } from '../components/LessonPlanView';
import { SourceDocPicker } from '../components/SourceDocPicker';
import { AiErrorBox, useAiStatus } from './AiSettingsPage';
import { fmtDate } from '../lib/format';

interface Draft { id?: string; title: string; subject: string; grade: number; topic: string; content: LessonPlan; source?: string }
type Saved = { id: string; title: string; subject: string; grade: number; topic: string; updated_at: string };

export function LessonAiPage() {
  const { status } = useAiStatus();
  const [saved, setSaved] = useState<Saved[]>([]);
  const [subject, setSubject] = useState('Toán');
  const [grade, setGrade] = useState(10);
  const [topic, setTopic] = useState('');
  const [periods, setPeriods] = useState(1);
  const [textbook, setTextbook] = useState('');
  const [requirements, setRequirements] = useState('');
  const [doc, setDoc] = useState<ExtractedDoc | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [adjust, setAdjust] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const refresh = useCallback(() => local(edu().lessons.list()).then(setSaved).catch((e: Error) => setErr(e.message)), []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const generate = async (extra?: { requirements: string; sourceText: string }) => {
    setErr(null);
    setMsg(null);
    setBusy(extra ? 'Đang điều chỉnh giáo án…' : 'AI đang soạn giáo án (có thể mất 1–2 phút)…');
    try {
      const r = await api<{ plan: LessonPlan; meta: { provider: string; model: string } }>('POST', '/api/ai/lesson-plan', {
        subject, grade, topic, periods, textbook: textbook || undefined,
        requirements: extra?.requirements ?? (requirements || undefined),
        sourceText: extra?.sourceText ?? doc?.text,
      });
      setDraft({ id: draft && extra ? draft.id : undefined, title: r.plan.title, subject, grade, topic, content: r.plan, source: doc?.fileName });
      setMsg(`Đã tạo bằng ${r.meta.provider}/${r.meta.model}. Hãy kiểm tra lại nội dung trước khi sử dụng.`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void generate();
  };
  const doAdjust = () =>
    draft &&
    generate({
      requirements: `Điều chỉnh giáo án hiện có (JSON trong tài liệu nguồn) theo yêu cầu sau, giữ nguyên các phần không được yêu cầu thay đổi: ${adjust}`,
      sourceText: JSON.stringify(draft.content),
    });

  const save = async () => {
    if (!draft) return;
    try {
      const id = await local(edu().lessons.save({ ...draft, title: draft.title || draft.content.title }));
      setDraft({ ...draft, id });
      setMsg('Đã lưu vào máy (dùng được khi ngoại tuyến).');
      await refresh();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const open = async (id: string) => {
    try {
      const l = await local(edu().lessons.get(id));
      if (l) {
        setDraft({ id: l.id, title: l.title, subject: l.subject, grade: l.grade, topic: l.topic, content: l.content, source: l.source ?? undefined });
        setSubject(l.subject);
        setGrade(l.grade);
        setTopic(l.topic);
        setMsg(null);
      }
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const remove = async (id: string) => {
    if (!window.confirm('Xóa giáo án này khỏi máy?')) return;
    await local(edu().lessons.delete(id)).catch((e: Error) => setErr(e.message));
    if (draft?.id === id) setDraft(null);
    await refresh();
  };

  return (
    <div>
      <PageHeader title="Soạn bài giảng AI" subtitle="Kế hoạch bài dạy theo GDPT 2018 / CV 5512: mục tiêu, 4 hoạt động, phiếu học tập, bài tập phân hóa, đánh giá." />
      {status && !status.ready && <div className="mb-4"><AiErrorBox kind="warn" message={`${status.message ?? ''} Giáo án đã lưu vẫn xem được.`} /></div>}
      <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
        <div className="space-y-4">
          <form onSubmit={submit} className="card space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2"><label className="label" htmlFor="subj">Môn học</label>
                <select id="subj" className="input" value={subject} onChange={(e) => setSubject(e.target.value)}>{SUBJECTS.map((s) => <option key={s}>{s}</option>)}</select></div>
              <div><label className="label" htmlFor="grade">Lớp</label>
                <select id="grade" className="input" value={grade} onChange={(e) => setGrade(Number(e.target.value))}>{Array.from({ length: 12 }, (_, i) => i + 1).map((g) => <option key={g} value={g}>{g}</option>)}</select></div>
            </div>
            <div><label className="label" htmlFor="topic">Bài / chủ đề</label><input id="topic" className="input" value={topic} onChange={(e) => setTopic(e.target.value)} required minLength={2} placeholder="VD: Hàm số bậc hai" /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="label" htmlFor="periods">Số tiết</label><input id="periods" type="number" min={1} max={10} className="input" value={periods} onChange={(e) => setPeriods(Number(e.target.value))} /></div>
              <div><label className="label" htmlFor="book">Bộ sách</label><input id="book" className="input" value={textbook} onChange={(e) => setTextbook(e.target.value)} placeholder="Kết nối tri thức…" /></div>
            </div>
            <div><label className="label" htmlFor="req">Yêu cầu thêm</label><textarea id="req" className="input h-20" value={requirements} onChange={(e) => setRequirements(e.target.value)} placeholder="VD: tăng hoạt động nhóm, có trò chơi khởi động…" /></div>
            <SourceDocPicker value={doc} onChange={setDoc} />
            <button className="btn-accent w-full" disabled={!!busy || !status?.ready || topic.trim().length < 2}><Sparkles className="h-4 w-4" /> Soạn bằng AI</button>
          </form>
          <div className="card">
            <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">Giáo án đã lưu ({saved.length})</h2>
              <button className="btn-ghost px-2 py-1 text-xs" onClick={() => { setDraft(null); setMsg(null); }}><FilePlus2 className="h-4 w-4" /> Mới</button></div>
            <ul className="max-h-80 space-y-1 overflow-auto text-sm">
              {saved.map((l) => (
                <li key={l.id} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${draft?.id === l.id ? 'bg-navy-100 dark:bg-navy-800' : 'hover:bg-slate-100 dark:hover:bg-navy-800/60'}`}>
                  <button className="min-w-0 flex-1 text-left" onClick={() => void open(l.id)}>
                    <div className="truncate font-medium">{l.title}</div>
                    <div className="text-xs text-slate-500">{l.subject} {l.grade} · {fmtDate(l.updated_at)}</div>
                  </button>
                  <button className="text-slate-400 hover:text-red-600" onClick={() => void remove(l.id)} aria-label={`Xóa ${l.title}`}><Trash2 className="h-4 w-4" /></button>
                </li>
              ))}
              {saved.length === 0 && <li className="text-slate-500">Chưa có.</li>}
            </ul>
          </div>
        </div>
        <div className="card min-h-[400px]">
          {busy && <div className="flex items-center gap-2 text-sm"><Spinner /> {busy}</div>}
          {err && <AiErrorBox message={err} />}
          {msg && !busy && <div className="mb-3"><Alert kind="success">{msg}</Alert></div>}
          {!draft && !busy && <p className="text-sm text-slate-500">Điền thông tin bên trái và bấm "Soạn bằng AI", hoặc mở giáo án đã lưu.</p>}
          {draft && !busy && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-end gap-2">
                <div className="flex-1"><label className="label" htmlFor="title">Tên giáo án</label><input id="title" className="input" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></div>
                <button className="btn-primary" onClick={() => void save()}><Save className="h-4 w-4" /> {draft.id ? 'Lưu thay đổi' : 'Lưu vào máy'}</button>
              </div>
              <div className="flex gap-2">
                <input className="input" placeholder="Yêu cầu điều chỉnh, VD: rút gọn hoạt động 2, thêm câu hỏi vận dụng thực tế" value={adjust} onChange={(e) => setAdjust(e.target.value)} aria-label="Yêu cầu điều chỉnh" />
                <button className="btn-ghost shrink-0" disabled={!status?.ready || adjust.trim().length < 3} onClick={() => void doAdjust()}><Wand2 className="h-4 w-4" /> Điều chỉnh bằng AI</button>
              </div>
              <LessonPlanView plan={draft.content} />
              <p className="text-xs text-slate-500">Xuất Word/PDF sẽ có ở Giai đoạn 4.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
