// Shared types and pure helpers for task edit/delete transitions.
import {
  hasRecord,
  isDay,
  isValidRule,
  prevDay,
  type TaskDayRecord,
  type TaskRepeat,
  type TaskSeries,
  type TaskSubject,
} from './days';

export type TaskScope = 'day' | 'onward';
export type TaskPatch = {
  title?: string; subject?: TaskSubject; detail?: string;
  repeat?: TaskRepeat; weekdays?: number; startDay?: string; endDay?: string | null;
};

export type TaskFacts = {
  earliestDay: string | null; otherActiveLines: number;
  targetHasPhoto?: boolean; destRecord?: TaskDayRecord; destHasPhoto?: boolean;
};

export type ChangeError = 'bad_request' | 'not_on_day' | 'no_days';
export type ChangeOp =
  | { kind: 'upsert_series'; series: TaskSeries }
  | { kind: 'upsert_day'; record: TaskDayRecord }
  | { kind: 'delete_day'; seriesId: string; day: string }
  | { kind: 'move_one_off_day'; seriesId: string; fromDay: string; toDay: string }
  | { kind: 'move_days_onward'; fromSeriesId: string; toSeriesId: string; fromDay: string; excludeDay?: string }
  | { kind: 'skip_days_onward'; seriesId: string; fromDay: string }
  | { kind: 'move_photos_day'; fromSeriesId: string; fromDay: string; toSeriesId: string; toDay: string }
  | { kind: 'move_photos_onward'; fromSeriesId: string; toSeriesId: string; fromDay: string; excludeDay?: string }
  | { kind: 'drop_photos_day'; seriesId: string; day: string }
  | { kind: 'drop_photos_onward'; seriesId: string; fromDay: string };

export type ChangeResult =
  | { ok: false; code: ChangeError }
  | { ok: true; activeId: string; series: readonly TaskSeries[]; days: readonly TaskDayRecord[]; ops: readonly ChangeOp[] };

export const fail = (code: ChangeError): ChangeResult => ({ ok: false, code });
export const hasSchedulePatch = (p: TaskPatch): boolean =>
  p.repeat !== undefined || p.weekdays !== undefined || p.startDay !== undefined || p.endDay !== undefined;
export const isDeadRule = (s: TaskSeries): boolean => s.endDay !== null && s.endDay < s.startDay;
export const emptySkipped = (seriesId: string, day: string): TaskDayRecord =>
  ({ seriesId, day, done: false, minutes: null, difficulty: null, note: '', skipped: true });
export const findDay = (days: readonly TaskDayRecord[], seriesId: string, day: string) =>
  days.find((r) => r.seriesId === seriesId && r.day === day);
export const replaceSeries = (list: readonly TaskSeries[], next: TaskSeries) =>
  list.map((s) => (s.id === next.id ? next : s));
export const upsertDay = (days: readonly TaskDayRecord[], rec: TaskDayRecord): readonly TaskDayRecord[] =>
  [...days.filter((r) => !(r.seriesId === rec.seriesId && r.day === rec.day)), rec];
export const removeDay = (days: readonly TaskDayRecord[], seriesId: string, day: string): readonly TaskDayRecord[] =>
  days.filter((r) => !(r.seriesId === seriesId && r.day === day));

export const effectiveDestDay = (target: TaskSeries | undefined, day: string, patchStart?: string): string | undefined =>
  patchStart ?? (target && target.repeat !== 'none' && day < target.startDay ? target.startDay : undefined);

export const deriveTaskFacts = (days: readonly TaskDayRecord[], id: string, day: string, destDay?: string): TaskFacts => {
  const mine = days.filter((r) => r.seriesId === id);
  const earliestDay = mine.reduce<string | null>((min, r) => (min === null || r.day < min ? r.day : min), null);
  const otherActiveLines = mine.filter((r) => r.day !== day && !r.skipped).length;
  const destRecord = destDay && destDay !== day ? mine.find((r) => r.day === destDay) : undefined;
  return { earliestDay, otherActiveLines, destRecord };
};

export const mergeFields = (cur: TaskSeries, patch: TaskPatch, startDay: string, fallbackEnd: string | null): TaskSeries => {
  const repeat = patch.repeat ?? cur.repeat;
  const weekdays = patch.weekdays !== undefined ? patch.weekdays : (repeat === 'weekly' ? cur.weekdays : 0);
  const endDay = patch.endDay !== undefined ? patch.endDay : (repeat === 'none' ? null : fallbackEnd);
  return {
    id: cur.id, title: patch.title ?? cur.title, subject: patch.subject ?? cur.subject,
    detail: patch.detail ?? cur.detail, repeat, weekdays, startDay, endDay, sort: cur.sort,
  };
};

export const cappedEnd = (cur: TaskSeries, d: string): string => {
  const before = prevDay(d);
  return cur.endDay !== null && cur.endDay < before ? cur.endDay : before;
};

// Keep an ended series's endDay (even when endDay < startDay) on non-schedule edits so shown days never widen.
export const ruleAllowed = (next: TaskSeries, cur: TaskSeries, patch: TaskPatch): boolean => {
  if (isValidRule(next)) return true;
  if (hasSchedulePatch(patch) || next.repeat === 'none') return false;
  return next.endDay !== null && next.endDay === cur.endDay && next.endDay < next.startDay
    && isDay(next.endDay) && isValidRule({ ...next, endDay: null });
};

export const skipStatus = (facts: TaskFacts, destDay: string, d: string): 'none' | 'empty' | 'recorded' => {
  if (destDay === d || !facts.destRecord?.skipped) return 'none';
  return hasRecord(facts.destRecord, Boolean(facts.destHasPhoto)) ? 'recorded' : 'empty';
};

export const splitFallbackEnd = (target: TaskSeries, newStart: string, patch: TaskPatch): string | null => {
  if (!hasSchedulePatch(patch)) return target.endDay;
  if (target.endDay !== null && target.endDay >= newStart) return target.endDay;
  return isDeadRule(target) ? target.endDay : null;
};
