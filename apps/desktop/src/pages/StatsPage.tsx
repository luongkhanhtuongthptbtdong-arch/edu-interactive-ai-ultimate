import { useEffect, useMemo, useState } from 'react';
import { FileDown } from 'lucide-react';
import { LEVEL_LABELS, TYPE_LABELS } from '@edu/ai-engine';
import { api, edu } from '../lib/bridge';
import { toCsv, type Agg, type ClassInfo, type ClassStats, type StatsBreakdown, type StatsOverview, type StatsSession } from '../lib/live-types';
import { Alert, PageHeader, Spinner } from '../components/ui';
import { BarList } from '../components/BarList';
import { fmtDay } from '../lib/format';

const pctText = (p: number | null) => (p === null ? '—' : `${String(p).replace('.', ',')}%`);
const num = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

/** Thống kê kết quả học tập từ các phiên học trực tiếp (dữ liệu trên máy chủ). */
export function StatsPage() {
  const [overview, setOverview] = useState<StatsOverview | null>(null);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [classId, setClassId] = useState('');
  const [cls, setCls] = useState<ClassStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [sort, setSort] = useState<'name' | 'pct'>('name');

  useEffect(() => {
    Promise.all([api<StatsOverview>('GET', '/api/stats/overview'), api<{ classes: ClassInfo[] }>('GET', '/api/classes')]).then(
      ([o, c]) => {
        setOverview(o);
        setClasses(c.classes);
      },
      (e: Error) => setError(e.message),
    );
  }, []);
  useEffect(() => {
    if (!classId) return setCls(null);
    setCls(null);
    api<ClassStats>('GET', `/api/stats/classes/${classId}`).then(setCls, (e: Error) => setError(e.message));
  }, [classId]);

  const students = useMemo(() => {
    if (!cls) return [];
    const s = [...cls.students];
    if (sort === 'pct') s.sort((a, b) => (b.percent ?? -1) - (a.percent ?? -1));
    return s;
  }, [cls, sort]);

  const exportClass = async () => {
    if (!cls) return;
    const csv = toCsv([
      ['STT', 'Họ và tên', 'Mã HS', 'Số phiên tham gia', 'Số phiên của lớp', 'Câu đã làm', 'Câu đúng', 'Điểm đạt', 'Điểm tối đa', 'Tỉ lệ (%)', 'Bài chờ chấm'],
      ...cls.students.map((s, i) => [i + 1, s.fullName, s.studentCode, s.sessionsJoined, s.sessionsTotal, s.answered, s.correct, s.score, s.maxScore, s.percent, s.pendingManual]),
    ]);
    const r = await edu().saveExport('csv', `thong-ke-${cls.class.name}`, csv);
    if (!r.ok) setError(r.error.message);
    else if (r.data) setMsg(`Đã lưu: ${r.data}`);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Thống kê kết quả"
        subtitle="Tính trên các câu đã mở trong phiên học trực tiếp; câu không nộp = 0 điểm; bài tự luận chưa chấm không tính vào điểm và được đếm riêng."
      />
      {error && <Alert kind="error">{error}</Alert>}
      {msg && <Alert kind="success">{msg}</Alert>}
      {!overview ? (!error && <Spinner />) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
            <Stat label="Lớp" value={overview.counts.classes} />
            <Stat label="Học sinh" value={overview.counts.students} />
            <Stat label="Phiên học" value={overview.counts.sessions} />
            <Stat label="Lượt tham gia" value={overview.counts.participants} />
            <Stat label="Bài nộp" value={overview.counts.responses} />
          </div>
          {overview.sessions.length === 0 ? (
            <Alert>Chưa có dữ liệu: hãy tổ chức một phiên ở mục “Lớp học tương tác trực tiếp”.</Alert>
          ) : (
            <div className="grid items-start gap-4 xl:grid-cols-2">
              <SessionTrend sessions={overview.sessions} title="Tỉ lệ điểm trung bình theo phiên (180 ngày gần nhất)" />
              <Breakdown data={overview} title="Theo mức độ nhận thức và dạng câu (mọi lớp)" />
            </div>
          )}
        </>
      )}

      <section className="card space-y-4" aria-label="Thống kê theo lớp">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-56">
            <label className="label" htmlFor="stats-class">Thống kê theo lớp</label>
            <select id="stats-class" className="input" value={classId} onChange={(e) => setClassId(e.target.value)}>
              <option value="">— Chọn lớp —</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          {cls && <button className="btn-ghost" onClick={() => void exportClass()}><FileDown className="h-4 w-4" /> Xuất CSV</button>}
        </div>
        {classId && !cls && <Spinner />}
        {cls && (
          cls.sessions.length === 0 ? <Alert>Lớp chưa có phiên học nào có câu hỏi được mở.</Alert> : (
            <>
              <div className="grid items-start gap-4 xl:grid-cols-2">
                <SessionTrend sessions={cls.sessions} title={`Các phiên của lớp ${cls.class.name}`} />
                <Breakdown data={cls} title="Theo mức độ nhận thức và dạng câu" />
              </div>
              <div>
                <div className="mb-2 flex items-center gap-2">
                  <h3 className="font-semibold">Kết quả từng học sinh</h3>
                  <label className="ml-auto text-sm">Sắp xếp{' '}
                    <select className="input inline-block w-auto py-1" value={sort} onChange={(e) => setSort(e.target.value as 'name' | 'pct')}>
                      <option value="name">Theo danh sách</option>
                      <option value="pct">Tỉ lệ điểm cao → thấp</option>
                    </select>
                  </label>
                </div>
                <table className="table" aria-label="Kết quả từng học sinh">
                  <thead><tr><th>Học sinh</th><th>Phiên tham gia</th><th>Câu đã làm</th><th>Câu đúng</th><th>Điểm</th><th className="w-56">Tỉ lệ</th><th>Chờ chấm</th></tr></thead>
                  <tbody>
                    {students.map((s) => (
                      <tr key={s.id}>
                        <td>{s.fullName}</td>
                        <td>{s.sessionsJoined}/{s.sessionsTotal}</td>
                        <td>{s.answered}/{s.total}</td>
                        <td>{s.correct}</td>
                        <td className="tabular-nums">{num(s.score)}/{num(s.maxScore)}</td>
                        <td><PctBar p={s.percent} /></td>
                        <td>{s.pendingManual || ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )
        )}
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="card py-4">
      <div className="label">{label}</div>
      <div className="text-3xl font-bold tabular-nums text-navy-900 dark:text-white">{value.toLocaleString('vi-VN')}</div>
    </div>
  );
}

function PctBar({ p }: { p: number | null }) {
  return (
    <div className="flex items-center gap-2" title={pctText(p)}>
      <span className="relative h-3 flex-1 rounded bg-slate-100 dark:bg-navy-950">
        {p !== null && <span className="absolute inset-y-0 left-0 rounded-r bg-navy-600 dark:bg-gold-400" style={{ width: `${p}%`, minWidth: p > 0 ? 4 : 0 }} />}
      </span>
      <span className="w-14 text-right tabular-nums">{pctText(p)}</span>
    </div>
  );
}

function SessionTrend({ sessions, title }: { sessions: StatsSession[]; title: string }) {
  return (
    <div className="card space-y-2">
      <h3 className="font-semibold">{title}</h3>
      <BarList
        ariaLabel={title}
        max={100}
        items={sessions.map((s) => ({
          label: `${fmtDay(s.createdAt)} ${s.title}`,
          value: s.percent ?? 0,
          display: pctText(s.percent),
          hint: `${s.title} (${fmtDay(s.createdAt)}): ${pctText(s.percent)} · ${s.participants} học sinh · ${s.answered}/${s.total} lượt câu đã làm`,
        }))}
      />
    </div>
  );
}

function aggHint(name: string, a: Agg) {
  return `${name}: ${pctText(a.percent)} điểm · ${a.correct}/${a.answered} lượt trả lời đúng · ${a.total} lượt câu${a.pendingManual ? ` · ${a.pendingManual} chờ chấm` : ''}`;
}

function Breakdown({ data, title }: { data: StatsBreakdown; title: string }) {
  return (
    <div className="card space-y-3">
      <h3 className="font-semibold">{title}</h3>
      <BarList ariaLabel="Tỉ lệ điểm theo mức độ" max={100}
        items={data.levels.map((l) => ({ label: LEVEL_LABELS[l.level], value: l.percent ?? 0, display: pctText(l.percent), hint: aggHint(LEVEL_LABELS[l.level], l) }))} />
      <BarList ariaLabel="Tỉ lệ điểm theo dạng câu" max={100}
        items={data.types.map((t) => ({ label: TYPE_LABELS[t.type], value: t.percent ?? 0, display: pctText(t.percent), hint: aggHint(TYPE_LABELS[t.type], t) }))} />
      <table className="table text-xs" aria-label="Bảng số liệu theo mức độ">
        <thead><tr><th>Mức độ</th><th>Lượt câu</th><th>Đã làm</th><th>Đúng</th><th>Tỉ lệ điểm</th></tr></thead>
        <tbody>{data.levels.map((l) => <tr key={l.level}><td>{LEVEL_LABELS[l.level]}</td><td>{l.total}</td><td>{l.answered}</td><td>{l.correct}</td><td>{pctText(l.percent)}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
