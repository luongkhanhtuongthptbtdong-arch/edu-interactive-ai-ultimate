import type { LiveAnswer, LiveItem, QuestionLevel, QuestionType } from '@edu/ai-engine';

/** Kiểu dữ liệu trả về từ API lớp học / phiên trực tiếp / thống kê của máy chủ. */
export interface ClassInfo { id: string; name: string; grade: number | null; subject: string | null; schoolYear: string | null; archived: boolean; createdAt: string; studentCount: number }
export interface StudentInfo { id: string; fullName: string; studentCode: string; createdAt: string }

export interface QuestionStats {
  answered: number; correct: number; pendingManual: number; avgScore: number | null; distribution: number[] | null;
  /** Đám mây từ: tần suất từ (đã gộp hoa/thường). */
  words?: { word: string; count: number }[] | null;
}
export interface SessionQuestion {
  id: string; seq: number; question: LiveItem; points: number; rightOrder: number[] | null;
  status: 'pending' | 'open' | 'closed'; revealed: boolean; slideIndex?: number | null; openedAt: string | null; closedAt: string | null; stats: QuestionStats;
}
export interface SessionParticipant {
  id: string; displayName: string; studentId: string | null; studentCode: string | null; joinedAt: string; online: boolean;
  answered: number; score: number; maxScore: number; pendingManual: number;
}
export interface SessionDetail {
  id: string; title: string; joinCode: string; joinUrl: string; publicBaseUrlConfigured: boolean; mode: 'roster' | 'open'; status: 'open' | 'ended';
  classId: string | null; className: string | null; rosterSize: number | null; currentQuestionId: string | null; createdAt: string; endedAt: string | null;
  slideCount?: number; currentSlide?: number | null; maxSlide?: number | null;
  questions: SessionQuestion[]; participants: SessionParticipant[];
}
export interface SessionSummary {
  id: string; title: string; joinCode: string; mode: 'roster' | 'open'; status: 'open' | 'ended'; classId: string | null; className: string | null;
  participants: number; questions: number; createdAt: string; endedAt: string | null; hasSlides?: boolean;
}
export interface ResponseRow {
  id: string; participantId: string; displayName: string; answer: LiveAnswer; score: number | null; maxScore: number;
  isCorrect: boolean | null; gradedBy: 'auto' | 'teacher' | null; submittedAt: string;
}

export interface Agg { score: number; maxScore: number; percent: number | null; answered: number; correct: number; total: number; pendingManual: number }
export interface StatsSession extends Agg { id: string; title: string; createdAt: string; participants: number }
export interface StatsBreakdown { levels: (Agg & { level: QuestionLevel })[]; types: (Agg & { type: QuestionType })[] }
export interface StatsOverview extends StatsBreakdown {
  counts: { classes: number; students: number; sessions: number; participants: number; responses: number };
  sessions: StatsSession[];
}
export interface ClassStats extends StatsBreakdown {
  class: { id: string; name: string };
  sessions: StatsSession[];
  students: (Agg & { id: string; fullName: string; studentCode: string; sessionsJoined: number; sessionsTotal: number })[];
}

/** CSV an toàn cho Excel (BOM UTF-8, chặn công thức). */
export function toCsv(rows: (string | number | null)[][]): string {
  const cell = (v: string | number | null) => {
    const s = v === null ? '' : String(v);
    const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  return '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
