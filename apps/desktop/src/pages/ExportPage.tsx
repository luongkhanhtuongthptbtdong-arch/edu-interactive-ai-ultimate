import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileText, FolderOpen, Plus, RefreshCw, Trash2, Wand2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { LEVEL_LABELS, QUESTION_LEVELS, SUBJECTS, TYPE_LABELS, type QuestionLevel, type QuestionType } from '@edu/ai-engine';
import type { ExamSpec } from '@edu/document-export';
import { edu, local, type ExamPlanSummary } from '../lib/bridge';
import { Alert, Badge, PageHeader, Spinner } from '../components/ui';
import { fmtDate } from '../lib/format';

type Tab = 'exam' | 'lesson';

export function ExportPage() {
  const [tab, setTab] = useState<Tab>('exam');
  return (
    <div>
      <PageHeader
        title="Xuất Word, PowerPoint, PDF"
        subtitle="Word: công thức là phương trình Word chỉnh sửa được (OMML). PDF: khổ A4, cùng lề với bản Word. PowerPoint: xuất từ mô-đun Thiết kế bài trình chiếu."
      />
      <div role="tablist" className="mb-4 flex gap-1 border-b border-slate-200 dark:border-navy-800">
        {([['exam', 'Tạo đề kiểm tra theo ma trận'], ['lesson', 'Xuất giáo án']] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${tab === id ? 'border-gold-500' : 'border-transparent text-slate-500'}`}>{label}</button>
        ))}
        <Link to="/slides" className="ml-auto self-center text-sm text-navy-600 underline dark:text-gold-400">Xuất PowerPoint (.pptx) → Thiết kế bài trình chiếu</Link>
      </div>
      {tab === 'exam' ? <ExamTab /> : <LessonTab />}
    </div>
  );
}

// ---------------- Tạo đề ----------------

type PartType = ExamSpec['parts'][number]['type'];
interface Row { chapter: string; level: QuestionLevel; count: number }
interface Part { type: PartType; pointsPerQuestion: number; rows: Row[] }
interface Stat { type: string; chapter: string; level: string; n: number }

const PART_TYPES: PartType[] = ['mcq', 'true_false', 'short_answer', 'essay', 'fill_blank', 'matching'];
const preset2025 = (): Part[] => [
  { type: 'mcq', pointsPerQuestion: 0.25, rows: [{ chapter: '', level: 'nhan_biet', count: 8 }, { chapter: '', level: 'thong_hieu', count: 4 }] },
  { type: 'true_false', pointsPerQuestion: 1, rows: [{ chapter: '', level: 'thong_hieu', count: 4 }] },
  { type: 'short_answer', pointsPerQuestion: 0.5, rows: [{ chapter: '', level: 'van_dung', count: 6 }] },
];
const randomSeed = () => Math.random().toString(36).slice(2, 10);
const fmt = (n: number) => String(Math.round(n * 1000) / 1000).replace('.', ',');
const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;

function ExamTab() {
  const [subject, setSubject] = useState('Toán');
  const [grade, setGrade] = useState(12);
  const [examName, setExamName] = useState('Kiểm tra giữa kì I');
  const [duration, setDuration] = useState(90);
  const [auth1, setAuth1] = useState('');
  const [auth2, setAuth2] = useState('');
  const [schoolYear, setSchoolYear] = useState('');
  const [codes, setCodes] = useState(4);
  const [codeStart, setCodeStart] = useState(101);
  const [seed, setSeed] = useState(randomSeed);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const [shuffleStatements, setShuffleStatements] = useState(false);
  const [tfScoring, setTfScoring] = useState<'ladder2025' | 'perStatement'>('ladder2025');
  const [parts, setParts] = useState<Part[]>(preset2025);
  const [formats, setFormats] = useState<{ docx: boolean; pdf: boolean }>({ docx: true, pdf: true });
  const [stats, setStats] = useState<Stat[]>([]);
  const [plan, setPlan] = useState<ExamPlanSummary | null>(null);
  const [result, setResult] = useState<{ dir: string; files: string[]; warnings: string[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadStats = useCallback(() => {
    local(edu().questions.stats(subject, grade)).then(setStats).catch((e: Error) => setErr(e.message));
  }, [subject, grade]);
  useEffect(() => loadStats(), [loadStats]);

  const chapters = useMemo(() => [...new Set(stats.map((s) => s.chapter).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi')), [stats]);
  const available = (type: string, chapter: string, level: string) => stats.filter((s) => s.type === type && s.level === level && (!chapter || s.chapter === chapter)).reduce((a, s) => a + s.n, 0);

  const request = () => ({
    subject,
    grade,
    spec: {
      examName, subject, grade, durationMinutes: duration, authority: [auth1, auth2].filter((s) => s.trim()), schoolYear,
      codes, codeStart, seed, shuffleQuestions, shuffleOptions, shuffleStatements, trueFalseScoring: tfScoring, parts,
    } satisfies ExamSpec,
  });

  // Mọi thay đổi làm kết quả kiểm tra cũ hết hiệu lực
  useEffect(() => {
    setPlan(null);
  }, [subject, grade, examName, duration, codes, codeStart, seed, shuffleQuestions, shuffleOptions, shuffleStatements, tfScoring, parts]);

  const totalQ = parts.reduce((s, p) => s + p.rows.reduce((a, r) => a + r.count, 0), 0);
  const estPoints = parts.reduce((s, p) => s + p.pointsPerQuestion * p.rows.reduce((a, r) => a + r.count, 0), 0);

  const updPart = (i: number, patch: Partial<Part>) => setParts((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const updRow = (i: number, ri: number, patch: Partial<Row>) => updPart(i, { rows: parts[i]!.rows.map((r, j) => (j === ri ? { ...r, ...patch } : r)) });

  const check = async () => {
    setErr(null);
    setResult(null);
    setBusy('Đang kiểm tra ma trận với ngân hàng…');
    try {
      setPlan(await local(edu().exports.examPlan(request())));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const build = async () => {
    setErr(null);
    setBusy('Đang tạo các mã đề, đáp án và xuất tệp…');
    try {
      const fm = (['docx', 'pdf'] as const).filter((f) => formats[f]);
      const r = await local(edu().exports.examBuild({ ...request(), formats: fm }));
      if (r) setResult(r);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const canBuild = plan && plan.shortages.length === 0 && !plan.issues.some((i) => i.severity === 'error') && (formats.docx || formats.pdf);

  return (
    <div className="grid gap-4 xl:grid-cols-[22rem_1fr]">
      <section className="card space-y-3" aria-label="Thông tin đề">
        <h3 className="font-bold">Thông tin đề</h3>
        <div className="grid grid-cols-2 gap-2">
          <label className="col-span-2"><span className="label">Tên bài kiểm tra</span><input className="input" value={examName} onChange={(e) => setExamName(e.target.value)} /></label>
          <label><span className="label">Môn</span>
            <select className="input" value={subject} onChange={(e) => setSubject(e.target.value)}>{SUBJECTS.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label><span className="label">Lớp</span>
            <select className="input" value={grade} onChange={(e) => setGrade(Number(e.target.value))}>{Array.from({ length: 12 }, (_, i) => i + 1).map((g) => <option key={g} value={g}>{g}</option>)}</select></label>
          <label><span className="label">Thời gian (phút)</span><input className="input" type="number" min={5} max={300} value={duration} onChange={(e) => setDuration(Number(e.target.value))} /></label>
          <label><span className="label">Năm học</span><input className="input" placeholder="2026–2027" value={schoolYear} onChange={(e) => setSchoolYear(e.target.value)} /></label>
          <label className="col-span-2"><span className="label">Dòng 1 tiêu đề trái (Sở GD&ĐT)</span><input className="input" value={auth1} onChange={(e) => setAuth1(e.target.value)} /></label>
          <label className="col-span-2"><span className="label">Dòng 2 tiêu đề trái (Trường)</span><input className="input" value={auth2} onChange={(e) => setAuth2(e.target.value)} /></label>
          <label><span className="label">Số mã đề</span><input className="input" type="number" min={1} max={24} value={codes} onChange={(e) => setCodes(Number(e.target.value))} /></label>
          <label><span className="label">Mã đề bắt đầu</span><input className="input" type="number" min={1} value={codeStart} onChange={(e) => setCodeStart(Number(e.target.value))} /></label>
          <label className="col-span-2"><span className="label">Hạt giống trộn đề (giữ nguyên → tạo lại y hệt)</span>
            <div className="flex gap-1"><input className="input" value={seed} onChange={(e) => setSeed(e.target.value)} />
              <button type="button" className="btn-ghost" title="Hạt giống mới" aria-label="Hạt giống mới" onClick={() => setSeed(randomSeed())}><RefreshCw className="h-4 w-4" /></button></div></label>
        </div>
        <fieldset className="space-y-1 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={shuffleQuestions} onChange={(e) => setShuffleQuestions(e.target.checked)} /> Trộn thứ tự câu trong từng phần</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={shuffleOptions} onChange={(e) => setShuffleOptions(e.target.checked)} /> Trộn phương án A–D (trừ câu có "Cả A và B", "Tất cả…")</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={shuffleStatements} onChange={(e) => setShuffleStatements(e.target.checked)} /> Trộn ý a)–d) câu Đúng/Sai</label>
        </fieldset>
        <label><span className="label">Tính điểm câu Đúng/Sai</span>
          <select className="input" value={tfScoring} onChange={(e) => setTfScoring(e.target.value as typeof tfScoring)}>
            <option value="ladder2025">Thang 2025: 1 ý 10%, 2 ý 25%, 3 ý 50%, 4 ý 100%</option>
            <option value="perStatement">Chia đều theo từng ý</option>
          </select></label>
      </section>

      <section className="space-y-4">
        <div className="card space-y-3" aria-label="Ma trận đề">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold">Ma trận đề</h3>
            <Badge tone="navy">Ngân hàng {subject} {grade}: {stats.reduce((a, s) => a + s.n, 0)} câu</Badge>
            <span className="text-sm text-slate-500">Tổng: {totalQ} câu · khoảng {fmt(estPoints)} điểm</span>
            <div className="ml-auto flex gap-2">
              <button className="btn-ghost" onClick={() => setParts(preset2025())}>Cấu trúc 2025</button>
              <button className="btn-ghost" disabled={parts.length >= 6} onClick={() => setParts((ps) => [...ps, { type: 'essay', pointsPerQuestion: 1, rows: [{ chapter: '', level: 'van_dung', count: 1 }] }])}>
                <Plus className="h-4 w-4" /> Thêm phần</button>
            </div>
          </div>
          {stats.length === 0 && <Alert kind="warn">Ngân hàng chưa có câu hỏi môn {subject} lớp {grade}. Hãy thêm câu hỏi ở mô-đun <Link className="underline" to="/question-bank">Ngân hàng câu hỏi</Link>.</Alert>}
          {parts.map((p, i) => (
            <div key={i} className="rounded-xl border border-slate-200 p-3 dark:border-navy-800" aria-label={`Phần ${i + 1}`}>
              <div className="mb-2 flex flex-wrap items-end gap-2">
                <b className="pb-2">Phần {['I', 'II', 'III', 'IV', 'V', 'VI'][i]}</b>
                <label><span className="label">Dạng câu</span>
                  <select className="input" value={p.type} onChange={(e) => updPart(i, { type: e.target.value as PartType })}>
                    {PART_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t as QuestionType]}</option>)}</select></label>
                <label><span className="label">Điểm mỗi câu</span>
                  <input className="input w-24" type="number" step={0.05} min={0} max={10} value={p.pointsPerQuestion} onChange={(e) => updPart(i, { pointsPerQuestion: Number(e.target.value) })} /></label>
                <span className="pb-2 text-xs text-slate-500">{p.type === 'essay' ? 'Câu tự luận có điểm riêng trong ngân hàng sẽ dùng điểm đó.' : ''}</span>
                <button className="btn-ghost ml-auto" aria-label={`Xóa phần ${i + 1}`} disabled={parts.length <= 1} onClick={() => setParts((ps) => ps.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
              </div>
              <table className="table">
                <thead><tr><th>Chương / chủ đề</th><th>Mức độ</th><th className="w-24">Số câu</th><th>Có trong ngân hàng</th><th /></tr></thead>
                <tbody>
                  {p.rows.map((r, ri) => {
                    const av = available(p.type, r.chapter, r.level);
                    return (
                      <tr key={ri}>
                        <td><select className="input" aria-label="Chương" value={r.chapter} onChange={(e) => updRow(i, ri, { chapter: e.target.value })}>
                          <option value="">Mọi chương</option>{chapters.map((c) => <option key={c} value={c}>{c}</option>)}</select></td>
                        <td><select className="input" aria-label="Mức độ" value={r.level} onChange={(e) => updRow(i, ri, { level: e.target.value as QuestionLevel })}>
                          {QUESTION_LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABELS[l]}</option>)}</select></td>
                        <td><input className="input" aria-label="Số câu" type="number" min={1} max={60} value={r.count} onChange={(e) => updRow(i, ri, { count: Number(e.target.value) })} /></td>
                        <td>{av >= r.count ? <Badge tone="green">{av} câu</Badge> : <Badge tone="red">{av} câu — thiếu</Badge>}</td>
                        <td><button className="btn-ghost" aria-label="Xóa dòng" disabled={p.rows.length <= 1} onClick={() => updPart(i, { rows: p.rows.filter((_, j) => j !== ri) })}><Trash2 className="h-4 w-4" /></button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <button className="btn-ghost mt-1" onClick={() => updPart(i, { rows: [...p.rows, { chapter: '', level: 'thong_hieu', count: 1 }] })}><Plus className="h-4 w-4" /> Thêm dòng</button>
            </div>
          ))}
          <p className="text-xs text-slate-500">"Có trong ngân hàng" đếm tổng số câu phù hợp; khi nhiều dòng dùng chung một nhóm câu, bước Kiểm tra sẽ tính chính xác (mỗi câu chỉ dùng một lần).</p>
        </div>

        <div className="card space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn-primary" onClick={check} disabled={!!busy}><Wand2 className="h-4 w-4" /> Kiểm tra ma trận</button>
            <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={formats.docx} onChange={(e) => setFormats({ ...formats, docx: e.target.checked })} /> Word (.docx)</label>
            <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={formats.pdf} onChange={(e) => setFormats({ ...formats, pdf: e.target.checked })} /> PDF</label>
            <button className="btn-accent" onClick={build} disabled={!canBuild || !!busy}><FileText className="h-4 w-4" /> Tạo {codes} mã đề + đáp án</button>
            {busy && <span className="flex items-center gap-2 text-sm"><Spinner /> {busy}</span>}
          </div>
          {err && <Alert kind="error">{err}</Alert>}
          {plan && (
            <div className="space-y-2" aria-label="Kết quả kiểm tra ma trận">
              {plan.shortages.length > 0 ? (
                <Alert kind="error">
                  <b>Ngân hàng không đủ câu hỏi:</b>
                  <ul className="list-disc pl-5">{plan.shortages.map((s, i) => (
                    <li key={i}>Phần {s.part + 1} – {TYPE_LABELS[s.type as QuestionType]} – {s.chapter || 'mọi chương'} – {LEVEL_LABELS[s.level as QuestionLevel]}: cần {s.needed}, còn {s.available}</li>
                  ))}</ul>
                </Alert>
              ) : (
                <Alert kind={plan.issues.some((i) => i.severity === 'error') ? 'error' : 'success'}>
                  Đủ {plan.questionCount} câu từ ngân hàng ({plan.bankSize} câu {subject} {grade}). Tổng điểm: <b>{fmt(plan.totalPoints)}</b>.
                </Alert>
              )}
              {plan.issues.length > 0 && (
                <Alert kind="warn">
                  <b>Kiểm tra nhất quán:</b>
                  <ul className="list-disc pl-5">{plan.issues.map((s, i) => <li key={i}>{s.severity === 'error' ? <b>Lỗi: </b> : 'Lưu ý: '}{s.message}</li>)}</ul>
                </Alert>
              )}
            </div>
          )}
          {result && (
            <Alert kind="success">
              <div className="mb-1 font-semibold">Đã tạo {result.files.length} tệp trong thư mục "{baseName(result.dir)}".</div>
              <ul className="space-y-0.5">{result.files.map((f) => (
                <li key={f} className="flex items-center gap-2"><FileText className="h-4 w-4" /><button className="underline" onClick={() => void edu().exports.open(f)}>{baseName(f)}</button></li>
              ))}</ul>
              <button className="btn-ghost mt-2" onClick={() => void edu().exports.reveal(result.files[0] ?? result.dir)}><FolderOpen className="h-4 w-4" /> Mở thư mục</button>
              {result.warnings.length > 0 && <div className="mt-2 text-amber-800">Cảnh báo: {result.warnings.join('; ')}</div>}
            </Alert>
          )}
        </div>
      </section>
    </div>
  );
}

// ---------------- Giáo án ----------------

function LessonTab() {
  const [items, setItems] = useState<{ id: string; title: string; subject: string; grade: number; topic: string; updated_at: string }[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ path: string; warnings: string[] } | null>(null);
  useEffect(() => {
    local(edu().lessons.list()).then(setItems).catch((e: Error) => setErr(e.message));
  }, []);
  const run = async (id: string, f: 'docx' | 'pdf' | 'html') => {
    setErr(null);
    setDone(null);
    setBusy(`${id}:${f}`);
    try {
      const r = await local(edu().exports.lesson(id, f));
      if (r) setDone(r);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  if (!items) return <Spinner />;
  return (
    <div className="card space-y-3">
      {err && <Alert kind="error">{err}</Alert>}
      {done && (
        <Alert kind="success">
          Đã lưu <button className="underline" onClick={() => void edu().exports.open(done.path)}>{baseName(done.path)}</button>.
          {done.warnings.length > 0 && <span> Cảnh báo: {done.warnings.join('; ')}</span>}
        </Alert>
      )}
      {items.length === 0 ? (
        <Alert>Chưa có giáo án đã lưu. Soạn và lưu giáo án ở mô-đun <Link className="underline" to="/lesson-ai">Soạn bài giảng AI</Link>.</Alert>
      ) : (
        <table className="table">
          <thead><tr><th>Giáo án</th><th>Môn / lớp</th><th>Cập nhật</th><th>Xuất</th></tr></thead>
          <tbody>
            {items.map((l) => (
              <tr key={l.id}>
                <td className="font-medium">{l.title}</td>
                <td>{l.subject} {l.grade}</td>
                <td>{fmtDate(l.updated_at)}</td>
                <td className="whitespace-nowrap">
                  {([['docx', 'Word'], ['pdf', 'PDF'], ['html', 'HTML5']] as const).map(([f, label]) => (
                    <button key={f} className="btn-ghost" disabled={!!busy} onClick={() => void run(l.id, f)} aria-label={`Xuất ${l.title} ra ${label}`}>
                      {busy === `${l.id}:${f}` ? <Spinner /> : null}{label}
                    </button>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
