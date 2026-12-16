import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { LEVEL_LABELS, QUESTION_LEVELS, QUESTION_TYPES, TYPE_LABELS, checkQuestions, questionSchema, type Question, type QuestionType } from '@edu/ai-engine';
import { Alert } from './ui';
import { QuestionView } from './QuestionView';

const blank = (type: QuestionType, base: Pick<Question, 'level' | 'stem' | 'explanation'>): Question => {
  switch (type) {
    case 'mcq': return { ...base, type, options: ['', '', '', ''], answerIndex: 0 };
    case 'true_false': return { ...base, type, statements: [0, 1, 2, 3].map(() => ({ text: '', correct: true })) };
    case 'short_answer': return { ...base, type, answer: '' };
    case 'essay': return { ...base, type, points: 1, rubric: [{ criterion: '', points: 1 }], sampleAnswer: '' };
    case 'matching': return { ...base, type, pairs: [{ left: '', right: '' }, { left: '', right: '' }] };
    case 'fill_blank': return { ...base, type, answers: [''] };
  }
};

/** Soạn câu hỏi thủ công cho 6 dạng, xem trước công thức và kiểm tra nhất quán trước khi lưu. */
export function QuestionEditor({ initial, onSave, onCancel }: { initial?: Question; onSave: (q: Question) => void; onCancel: () => void }) {
  const [q, setQ] = useState<Question>(initial ?? blank('mcq', { level: 'nhan_biet', stem: '', explanation: '' }));
  const [err, setErr] = useState<string | null>(null);
  const set = (patch: Partial<Question>) => setQ({ ...q, ...patch } as Question);

  const submit = () => {
    const r = questionSchema.safeParse(q);
    if (!r.success) return setErr(`Chưa hợp lệ: ${r.error.issues[0]?.path.join('.')} — ${r.error.issues[0]?.message}`);
    const issues = checkQuestions([r.data]).filter((i) => i.severity === 'error');
    if (issues.length) return setErr(issues.map((i) => i.message).join('; '));
    onSave(r.data);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <div><label className="label" htmlFor="qt">Dạng</label>
            <select id="qt" className="input" value={q.type} onChange={(e) => setQ(blank(e.target.value as QuestionType, { level: q.level, stem: q.stem, explanation: q.explanation }))}>
              {QUESTION_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}</select></div>
          <div><label className="label" htmlFor="ql">Mức độ</label>
            <select id="ql" className="input" value={q.level} onChange={(e) => set({ level: e.target.value as Question['level'] })}>
              {QUESTION_LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABELS[l]}</option>)}</select></div>
        </div>
        <div><label className="label" htmlFor="qs">Đề bài (công thức: $...$){q.type === 'fill_blank' ? ' — dùng ___ cho chỗ trống' : ''}</label>
          <textarea id="qs" className="input h-24" value={q.stem} onChange={(e) => set({ stem: e.target.value })} /></div>
        {q.type === 'mcq' && q.options.map((o, i) => (
          <div key={i} className="flex items-center gap-2">
            <input type="radio" name="ans" checked={q.answerIndex === i} onChange={() => set({ answerIndex: i })} aria-label={`Đáp án ${String.fromCharCode(65 + i)}`} />
            <input className="input" placeholder={`Phương án ${String.fromCharCode(65 + i)}`} value={o} onChange={(e) => set({ options: q.options.map((x, k) => (k === i ? e.target.value : x)) })} />
          </div>
        ))}
        {q.type === 'true_false' && q.statements.map((s, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-5">{String.fromCharCode(97 + i)})</span>
            <input className="input" value={s.text} onChange={(e) => set({ statements: q.statements.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)) })} aria-label={`Ý ${String.fromCharCode(97 + i)}`} />
            <select className="input w-24" value={s.correct ? 'd' : 's'} onChange={(e) => set({ statements: q.statements.map((x, k) => (k === i ? { ...x, correct: e.target.value === 'd' } : x)) })} aria-label={`Đúng/Sai ý ${String.fromCharCode(97 + i)}`}><option value="d">Đúng</option><option value="s">Sai</option></select>
          </div>
        ))}
        {q.type === 'short_answer' && <div><label className="label" htmlFor="sa">Đáp án</label><input id="sa" className="input" value={q.answer} onChange={(e) => set({ answer: e.target.value })} /></div>}
        {q.type === 'fill_blank' && (
          <div className="space-y-1"><div className="label">Đáp án theo thứ tự chỗ trống</div>
            {q.answers.map((a, i) => <div key={i} className="flex gap-2"><input className="input" value={a} onChange={(e) => set({ answers: q.answers.map((x, k) => (k === i ? e.target.value : x)) })} aria-label={`Chỗ trống ${i + 1}`} />
              <button className="btn-ghost px-2" onClick={() => set({ answers: q.answers.filter((_, k) => k !== i) })} disabled={q.answers.length <= 1} aria-label="Bỏ"><Trash2 className="h-4 w-4" /></button></div>)}
            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => set({ answers: [...q.answers, ''] })}><Plus className="h-3 w-3" /> Thêm chỗ trống</button></div>
        )}
        {q.type === 'matching' && (
          <div className="space-y-1"><div className="label">Các cặp ghép đúng</div>
            {q.pairs.map((p, i) => <div key={i} className="flex gap-2">
              <input className="input" value={p.left} placeholder="Cột A" onChange={(e) => set({ pairs: q.pairs.map((x, k) => (k === i ? { ...x, left: e.target.value } : x)) })} />
              <input className="input" value={p.right} placeholder="Cột B" onChange={(e) => set({ pairs: q.pairs.map((x, k) => (k === i ? { ...x, right: e.target.value } : x)) })} />
              <button className="btn-ghost px-2" disabled={q.pairs.length <= 2} onClick={() => set({ pairs: q.pairs.filter((_, k) => k !== i) })} aria-label="Bỏ cặp"><Trash2 className="h-4 w-4" /></button></div>)}
            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => set({ pairs: [...q.pairs, { left: '', right: '' }] })}><Plus className="h-3 w-3" /> Thêm cặp</button></div>
        )}
        {q.type === 'essay' && (
          <div className="space-y-1">
            <div><label className="label" htmlFor="ep">Điểm câu</label><input id="ep" type="number" min={0} step="0.25" className="input" value={q.points ?? 0} onChange={(e) => set({ points: Number(e.target.value) })} /></div>
            <div className="label">Thang điểm</div>
            {q.rubric.map((r, i) => <div key={i} className="flex gap-2">
              <input className="input" placeholder="Tiêu chí" value={r.criterion} onChange={(e) => set({ rubric: q.rubric.map((x, k) => (k === i ? { ...x, criterion: e.target.value } : x)) })} />
              <input type="number" step="0.25" min={0} className="input w-24" value={r.points} onChange={(e) => set({ rubric: q.rubric.map((x, k) => (k === i ? { ...x, points: Number(e.target.value) } : x)) })} aria-label="Điểm tiêu chí" />
              <button className="btn-ghost px-2" disabled={q.rubric.length <= 1} onClick={() => set({ rubric: q.rubric.filter((_, k) => k !== i) })} aria-label="Bỏ tiêu chí"><Trash2 className="h-4 w-4" /></button></div>)}
            <button className="btn-ghost px-2 py-1 text-xs" onClick={() => set({ rubric: [...q.rubric, { criterion: '', points: 0 }] })}><Plus className="h-3 w-3" /> Thêm tiêu chí</button>
            <div><label className="label" htmlFor="es">Bài giải mẫu</label><textarea id="es" className="input h-20" value={q.sampleAnswer} onChange={(e) => set({ sampleAnswer: e.target.value })} /></div>
          </div>
        )}
        <div><label className="label" htmlFor="qe">Lời giải / hướng dẫn</label><textarea id="qe" className="input h-20" value={q.explanation} onChange={(e) => set({ explanation: e.target.value })} /></div>
        {err && <Alert kind="error">{err}</Alert>}
        <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={onCancel}>Hủy</button><button className="btn-primary" onClick={submit}>Lưu câu hỏi</button></div>
      </div>
      <div className="rounded-xl border border-dashed border-slate-300 p-4 dark:border-navy-700"><div className="label">Xem trước</div><QuestionView q={q} /></div>
    </div>
  );
}
