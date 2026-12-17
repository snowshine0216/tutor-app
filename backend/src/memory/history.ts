// 学习情况 · 答题记录 (D34): the attempts that count (a re-checked sheet only once, D18), filtered and paged.
import type { Attempt } from './attempts';
import { filterAttempts, type AttemptFilter } from './filter';
import { latestHomework } from './summary';

export { filterAttempts, type AttemptFilter } from './filter';
type Paging = { page: number; size: number };

export const attemptHistory = (all: readonly Attempt[], f: AttemptFilter, p: Paging) => {
  const list = filterAttempts(latestHomework(all), f).sort((a, b) => b.ts - a.ts);
  const rows = list.slice((p.page - 1) * p.size, p.page * p.size)
    .map(({ id, ts, day, source, subject, skill, question, student, correct, right, err, failCount }) => ({ id, ts, day, source, subject, skill, question, student, correct, right, err, failCount }));
  return { rows, total: list.length, ...p };
};
export type AttemptPage = ReturnType<typeof attemptHistory>;
