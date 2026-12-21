// 学习情况 · 答题记录 (D34): the attempts that count (a re-checked sheet only once, D18), filtered and paged.
import type { Attempt } from './attempts';
import { filterAttempts, type AttemptFilter } from './filter';
import { latestHomework } from './summary';

export { filterAttempts } from './filter';
type Paging = { page: number; size: number };

// figure.display: text-only rows say nothing is available; a visual row links its attempt-scoped image; a known visual
// question saved without a crop says so (missing), offers no URL and names its own occurrence so a crop can be staged for it.
type Occurrence = { scope: string; n: number; part: string };
type FigureView = { available: boolean; url?: string; missing?: boolean; occurrence?: Occurrence };
const KEY = /^(.*)\|(\d+)\|([^|]*)\|[0-9a-f]*$/; // "scope|n|part|hash" (attempts.ts)
const occurrenceOf = (key: string): Occurrence | undefined => {
  const m = KEY.exec(key);
  return m ? { scope: m[1], n: Number(m[2]), part: m[3] } : undefined;
};
export const figureView = (a: Pick<Attempt, 'id' | 'figure'>): FigureView => {
  if (a.figure?.available) return { available: true, url: `/api/attempts/${encodeURIComponent(a.id)}/figure` };
  const occurrence = a.figure?.missing ? occurrenceOf(a.figure.key) : undefined;
  return a.figure?.missing ? { available: false, missing: true, ...(occurrence ? { occurrence } : {}) } : { available: false };
};

export const attemptHistory = (all: readonly Attempt[], f: AttemptFilter, p: Paging) => {
  const list = filterAttempts(latestHomework(all), f).sort((a, b) => b.ts - a.ts);
  const rows = list.slice((p.page - 1) * p.size, p.page * p.size)
    .map((a) => ({ id: a.id, ts: a.ts, day: a.day, source: a.source, subject: a.subject, skill: a.skill, question: a.question, student: a.student,
      correct: a.correct, right: a.right, err: a.err, failCount: a.failCount, figure: figureView(a) }));
  return { rows, total: list.length, ...p };
};
export type AttemptPage = ReturnType<typeof attemptHistory>;
