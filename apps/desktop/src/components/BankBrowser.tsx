import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { LEVEL_LABELS, QUESTION_LEVELS, QUESTION_TYPES, SUBJECTS, TYPE_LABELS, type QuestionLevel, type QuestionType } from '@edu/ai-engine';
import { edu, type BankItem } from '../lib/bridge';
import { Alert, Badge, Spinner } from './ui';
import { MathText } from './MathText';

/** Duyệt ngân hàng câu hỏi cục bộ, chọn nhiều câu để thêm (phiên lớp học, gói SCORM...). */
export function BankBrowser({
  pickedKeys,
  onAdd,
  addLabel = (n) => `Thêm ${n} câu vào phiên`,
  types = QUESTION_TYPES,
}: {
  pickedKeys: Set<string>;
  onAdd: (items: BankItem[]) => void;
  addLabel?: (n: number) => string;
  /** Dạng câu được phép chọn. */
  types?: readonly QuestionType[];
}) {
  const [subject, setSubject] = useState('');
  const [grade, setGrade] = useState('');
  const [type, setType] = useState<QuestionType | ''>('');
  const [level, setLevel] = useState<QuestionLevel | ''>('');
  const [q, setQ] = useState('');
  const [items, setItems] = useState<BankItem[] | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      void edu()
        .questions.list({ ...(subject ? { subject } : {}), ...(grade ? { grade: Number(grade) } : {}), ...(type ? { type } : {}), ...(level ? { level } : {}), ...(q.trim() ? { q: q.trim() } : {}) })
        .then((r) => (r.ok ? (setItems(r.data), setError(null)) : setError(r.error.message)));
    }, 200);
    return () => clearTimeout(t);
  }, [subject, grade, type, level, q]);
  const avail = (items ?? []).filter((it) => !pickedKeys.has(it.id) && types.includes(it.question.type));
  return (
    <section className="card space-y-3" aria-label="Ngân hàng câu hỏi">
      <h3 className="font-semibold">Ngân hàng câu hỏi</h3>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        <select className="input" aria-label="Môn" value={subject} onChange={(e) => setSubject(e.target.value)}><option value="">Mọi môn</option>{SUBJECTS.map((s) => <option key={s}>{s}</option>)}</select>
        <select className="input" aria-label="Lớp" value={grade} onChange={(e) => setGrade(e.target.value)}><option value="">Mọi khối</option>{Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>Lớp {i + 1}</option>)}</select>
        <select className="input" aria-label="Dạng" value={type} onChange={(e) => setType(e.target.value as QuestionType | '')}><option value="">Mọi dạng</option>{types.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}</select>
        <select className="input" aria-label="Mức độ" value={level} onChange={(e) => setLevel(e.target.value as QuestionLevel | '')}><option value="">Mọi mức độ</option>{QUESTION_LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABELS[l]}</option>)}</select>
        <input className="input" aria-label="Tìm câu hỏi" placeholder="Tìm…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {error && <Alert kind="error">{error}</Alert>}
      {!items ? <Spinner /> : avail.length === 0 ? <p className="text-sm text-slate-500">Không có câu hỏi phù hợp (thêm câu hỏi ở mục Ngân hàng câu hỏi).</p> : (
        <>
          <ul className="max-h-[28rem] space-y-1 overflow-y-auto">
            {avail.map((it) => (
              <li key={it.id}>
                <label className="flex gap-2 rounded p-1.5 text-sm hover:bg-slate-50 dark:hover:bg-navy-800">
                  <input type="checkbox" aria-label={`Chọn: ${it.question.stem.slice(0, 60)}`} checked={chosen.includes(it.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, it.id] : chosen.filter((x) => x !== it.id))} />
                  <span className="min-w-0">
                    <MathText text={it.question.stem} />{' '}
                    <Badge tone="navy">{TYPE_LABELS[it.question.type]}</Badge> <Badge tone="gold">{LEVEL_LABELS[it.question.level]}</Badge> <Badge>{it.subject} {it.grade}</Badge>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button className="btn-primary" disabled={!chosen.length} onClick={() => { onAdd(avail.filter((it) => chosen.includes(it.id))); setChosen([]); }}>
              <Plus className="h-4 w-4" /> {addLabel(chosen.length)}
            </button>
            <button className="btn-ghost" onClick={() => setChosen(avail.map((it) => it.id))}>Chọn tất cả ({avail.length})</button>
          </div>
        </>
      )}
    </section>
  );
}
