import type { LessonPlan } from '@edu/ai-engine';
import { MathText } from './MathText';

type Activity = LessonPlan['activities']['warmUp'];
const LEVEL: Record<string, string> = { co_ban: 'Cơ bản', kha: 'Khá', nang_cao: 'Nâng cao' };

function ActivityBlock({ a, label }: { a: Activity; label: string }) {
  return (
    <section className="rounded-xl border border-slate-200 p-4 dark:border-navy-800">
      <h4 className="font-semibold text-navy-800 dark:text-gold-400">{label}: <MathText text={a.name} /> {a.durationMinutes ? <span className="text-xs font-normal text-slate-500">({a.durationMinutes} phút)</span> : null}</h4>
      <dl className="mt-2 grid gap-1 text-sm">
        <div><dt className="inline font-semibold">a) Mục tiêu: </dt><dd className="inline"><MathText text={a.objective} /></dd></div>
        <div><dt className="inline font-semibold">b) Nội dung: </dt><dd className="inline"><MathText text={a.content} /></dd></div>
        <div><dt className="inline font-semibold">c) Sản phẩm: </dt><dd className="inline"><MathText text={a.product} /></dd></div>
      </dl>
      <div className="mt-2 text-sm font-semibold">d) Tổ chức thực hiện</div>
      <table className="table mt-1">
        <thead><tr><th>Bước</th><th>Giáo viên</th><th>Học sinh</th></tr></thead>
        <tbody>{a.organization.map((o, i) => <tr key={i}><td className="font-semibold">{o.step}</td><td><MathText text={o.teacher} /></td><td><MathText text={o.students} /></td></tr>)}</tbody>
      </table>
    </section>
  );
}

const List = ({ items }: { items: string[] }) => <ul className="list-disc space-y-0.5 pl-5 text-sm">{items.map((x, i) => <li key={i}><MathText text={x} /></li>)}</ul>;

export function LessonPlanView({ plan }: { plan: LessonPlan }) {
  return (
    <article className="space-y-4">
      <h2 className="text-xl font-bold"><MathText text={plan.title} /></h2>
      {plan.assumptions.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/30">
          <b>Giả thiết AI đã dùng (cần giáo viên kiểm tra):</b><List items={plan.assumptions} />
        </div>
      )}
      <section><h3 className="font-bold">I. Mục tiêu</h3>
        <div className="mt-1 grid gap-3 md:grid-cols-3">
          <div><div className="text-sm font-semibold">1. Kiến thức</div><List items={plan.objectives.knowledge} /></div>
          <div><div className="text-sm font-semibold">2. Năng lực</div><List items={plan.objectives.competencies} /></div>
          <div><div className="text-sm font-semibold">3. Phẩm chất</div><List items={plan.objectives.qualities} /></div>
        </div>
      </section>
      <section><h3 className="font-bold">II. Thiết bị dạy học và học liệu</h3>
        <div className="grid gap-3 md:grid-cols-2"><div><div className="text-sm font-semibold">Giáo viên</div><List items={plan.materials.teacher} /></div><div><div className="text-sm font-semibold">Học sinh</div><List items={plan.materials.students} /></div></div>
      </section>
      <section className="space-y-3"><h3 className="font-bold">III. Tiến trình dạy học</h3>
        <ActivityBlock a={plan.activities.warmUp} label="Hoạt động 1 (Mở đầu)" />
        {plan.activities.knowledge.map((a, i) => <ActivityBlock key={i} a={a} label={`Hoạt động 2.${i + 1} (Hình thành kiến thức)`} />)}
        <ActivityBlock a={plan.activities.practice} label="Hoạt động 3 (Luyện tập)" />
        <ActivityBlock a={plan.activities.application} label="Hoạt động 4 (Vận dụng)" />
      </section>
      {plan.interactiveQuestions.length > 0 && (
        <section><h3 className="font-bold">Lời dẫn & câu hỏi tương tác</h3>
          <table className="table"><thead><tr><th>Thời điểm</th><th>Câu hỏi</th><th>Kỳ vọng</th></tr></thead>
            <tbody>{plan.interactiveQuestions.map((q, i) => <tr key={i}><td>{q.moment}</td><td><MathText text={q.question} /></td><td><MathText text={q.expected} /></td></tr>)}</tbody></table>
        </section>
      )}
      {plan.worksheet.length > 0 && (
        <section><h3 className="font-bold">Phiếu học tập</h3>
          <ol className="list-decimal space-y-2 pl-5 text-sm">{plan.worksheet.map((w, i) => <li key={i}><MathText text={w.question} /><div className="text-slate-500">Đáp án: <MathText text={w.answer} /></div></li>)}</ol>
        </section>
      )}
      {plan.differentiatedExercises.length > 0 && (
        <section><h3 className="font-bold">Bài tập phân hóa</h3>
          <table className="table"><thead><tr><th>Mức</th><th>Nhiệm vụ</th><th>Đáp án / hướng dẫn</th></tr></thead>
            <tbody>{plan.differentiatedExercises.map((d, i) => <tr key={i}><td>{LEVEL[d.level]}</td><td><MathText text={d.task} /></td><td><MathText text={d.answer} /></td></tr>)}</tbody></table>
        </section>
      )}
      {plan.assessment.length > 0 && (
        <section><h3 className="font-bold">Đánh giá</h3>
          <table className="table"><thead><tr><th>Tiêu chí</th><th>Phương pháp</th><th>Công cụ</th></tr></thead>
            <tbody>{plan.assessment.map((a, i) => <tr key={i}><td>{a.criterion}</td><td>{a.method}</td><td>{a.tool}</td></tr>)}</tbody></table>
        </section>
      )}
    </article>
  );
}
