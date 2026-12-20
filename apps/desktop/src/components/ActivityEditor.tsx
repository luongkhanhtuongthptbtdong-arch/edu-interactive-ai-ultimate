import { useState } from 'react';
import { Database, Pencil, Plus, X } from 'lucide-react';
import {
  ITEM_LABELS, QUESTION_TYPES, SURVEY_TYPES, isSurvey,
  type LiveItem, type LiveItemType, type Question, type QuestionType, type Survey,
} from '@edu/ai-engine';
import { QuestionEditor } from './QuestionEditor';
import { QuestionView } from './QuestionView';
import { BankBrowser } from './BankBrowser';
import { Modal } from './ui';

const LETTERS = 'ABCDEFGH';

/** Hoạt động mới theo dạng (giữ lại đề bài đang có). */
export function blankItem(type: LiveItemType, stem = ''): LiveItem {
  const base = { level: 'nhan_biet' as const, stem, explanation: '' };
  switch (type) {
    case 'poll': return { type, stem, options: ['', ''] };
    case 'word_cloud': return { type, stem, maxWords: 1 };
    case 'open_text': return { type, stem };
    case 'mcq': return { ...base, type, options: ['', '', '', ''], answerIndex: 0 };
    case 'true_false': return { ...base, type, statements: [0, 1, 2, 3].map(() => ({ text: '', correct: true })) };
    case 'short_answer': return { ...base, type, answer: '' };
    case 'essay': return { ...base, type, points: 1, rubric: [{ criterion: '', points: 1 }], sampleAnswer: '' };
    case 'matching': return { ...base, type, pairs: [{ left: '', right: '' }, { left: '', right: '' }] };
    case 'fill_blank': return { ...base, type, answers: [''] };
  }
}

/** Soạn hoạt động của slide: khảo sát soạn ngay tại chỗ; câu hỏi có đáp án dùng trình soạn câu hỏi (có kiểm tra nhất quán) hoặc lấy từ ngân hàng. */
export function ActivityEditor({ value, onChange }: { value: LiveItem | null; onChange: (v: LiveItem) => void }) {
  const [editQ, setEditQ] = useState(false);
  const [bank, setBank] = useState(false);
  const item = value ?? blankItem('mcq');
  const set = (patch: Partial<Survey>) => onChange({ ...item, ...patch } as LiveItem);
  return (
    <div className="space-y-2">
      <label><span className="label">Dạng hoạt động</span>
        <select className="input" value={item.type} onChange={(e) => onChange(blankItem(e.target.value as LiveItemType, item.stem))}>
          <optgroup label="Khảo sát — không chấm điểm">
            {SURVEY_TYPES.map((t) => <option key={t} value={t}>{ITEM_LABELS[t]}</option>)}
          </optgroup>
          <optgroup label="Câu hỏi có đáp án — chấm tự động">
            {QUESTION_TYPES.map((t) => <option key={t} value={t}>{ITEM_LABELS[t as QuestionType]}</option>)}
          </optgroup>
        </select>
      </label>

      {isSurvey(item) ? (
        <>
          <label><span className="label">Câu hỏi / yêu cầu</span>
            <textarea className="input min-h-20" value={item.stem} onChange={(e) => set({ stem: e.target.value })}
              placeholder={item.type === 'word_cloud' ? 'VD: Một từ em nghĩ tới khi nghe "hàm số"?' : item.type === 'poll' ? 'VD: Em hiểu bài đến đâu?' : 'VD: Em còn thắc mắc gì về bài học?'} /></label>
          {item.type === 'poll' && (
            <div className="space-y-1">
              <span className="label">Phương án (không có đáp án đúng)</span>
              {item.options.map((o, i) => (
                <div key={i} className="flex items-center gap-1">
                  <b className="w-5">{LETTERS[i]}.</b>
                  <input className="input" aria-label={`Phương án bình chọn ${LETTERS[i]}`} value={o} onChange={(e) => set({ options: item.options.map((x, k) => (k === i ? e.target.value : x)) })} />
                  <button className="btn-ghost" aria-label={`Xóa phương án ${LETTERS[i]}`} disabled={item.options.length <= 2} onClick={() => set({ options: item.options.filter((_, k) => k !== i) })}><X className="h-3 w-3" /></button>
                </div>
              ))}
              {item.options.length < 8 && <button className="btn-ghost text-xs" onClick={() => set({ options: [...item.options, ''] })}><Plus className="h-3 w-3" /> Thêm phương án</button>}
            </div>
          )}
          {item.type === 'word_cloud' && (
            <label><span className="label">Mỗi học sinh gửi tối đa</span>
              <select className="input" value={item.maxWords} onChange={(e) => set({ maxWords: Number(e.target.value) })}>
                {[1, 2, 3].map((n) => <option key={n} value={n}>{n} từ</option>)}
              </select></label>
          )}
          <p className="text-xs text-slate-500">Khảo sát không có đáp án đúng và không tính vào điểm của học sinh.</p>
        </>
      ) : (
        <>
          {item.stem ? (
            <div className="rounded-lg border border-slate-200 p-2 dark:border-navy-800"><QuestionView q={item} /></div>
          ) : (
            <p className="text-sm text-slate-500">Chưa soạn nội dung câu hỏi.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" onClick={() => setEditQ(true)}><Pencil className="h-4 w-4" /> {item.stem ? 'Sửa câu hỏi' : 'Soạn câu hỏi'}</button>
            <button className="btn-ghost" onClick={() => setBank(true)}><Database className="h-4 w-4" /> Lấy từ ngân hàng</button>
          </div>
        </>
      )}

      {editQ && !isSurvey(item) && (
        <Modal title="Câu hỏi của slide" onClose={() => setEditQ(false)}>
          <QuestionEditor initial={item} onCancel={() => setEditQ(false)} onSave={(q: Question) => { onChange(q); setEditQ(false); }} />
        </Modal>
      )}
      {bank && (
        <Modal title="Chọn câu hỏi từ ngân hàng" onClose={() => setBank(false)}>
          <BankBrowser pickedKeys={new Set()} addLabel={() => 'Dùng câu hỏi đã chọn (câu đầu tiên)'} onAdd={(items) => { if (items[0]) onChange(items[0].question); setBank(false); }} />
        </Modal>
      )}
    </div>
  );
}
