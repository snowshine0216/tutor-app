// Pure edit and delete transitions for task series and day records. Returns new state and minimal SQL ops.
import {
  hasRecord,
  isTaskOnDay,
  isValidRule,
  prevDay,
  type TaskDayRecord,
  type TaskRepeat,
  type TaskSeries,
  type TaskSubject,
} from './days';

export type TaskScope = 'day' | 'onward';
export type TaskPatch = {
  title?: string;
  subject?: TaskSubject;
  detail?: string;
  repeat?: TaskRepeat;
  weekdays?: number;
  startDay?: string;
  endDay?: string | null;
};

export type ChangeError = 'bad_request' | 'not_on_day';
export type ChangeOp =
  | { kind: 'upsert_series'; series: TaskSeries }
  | { kind: 'upsert_day'; record: TaskDayRecord }
  | { kind: 'move_one_off_day'; seriesId: string; fromDay: string; toDay: string }
  | { kind: 'move_days_onward'; fromSeriesId: string; toSeriesId: string; fromDay: string }
  | { kind: 'skip_days_onward'; seriesId: string; fromDay: string };

type ChangeResult =
  | { ok: false; code: ChangeError }
  | { ok: true; activeId: string; series: readonly TaskSeries[]; days: readonly TaskDayRecord[]; ops: readonly ChangeOp[] };

const fail = (code: ChangeError): ChangeResult => ({ ok: false, code });
const hasSchedulePatch = (p: TaskPatch): boolean =>
  p.repeat !== undefined || p.weekdays !== undefined || p.startDay !== undefined || p.endDay !== undefined;
const emptySkipped = (seriesId: string, day: string): TaskDayRecord =>
  ({ seriesId, day, done: false, minutes: null, difficulty: null, note: '', skipped: true });
const findDay = (days: readonly TaskDayRecord[], seriesId: string, day: string) =>
  days.find((r) => r.seriesId === seriesId && r.day === day);
const replaceSeries = (list: readonly TaskSeries[], next: TaskSeries) =>
  list.map((s) => (s.id === next.id ? next : s));
const upsertDay = (days: readonly TaskDayRecord[], rec: TaskDayRecord): readonly TaskDayRecord[] =>
  [...days.filter((r) => !(r.seriesId === rec.seriesId && r.day === rec.day)), rec];

const mergeFields = (cur: TaskSeries, patch: TaskPatch, startDay: string, fallbackEnd: string | null): TaskSeries => {
  const repeat = patch.repeat ?? cur.repeat;
  const weekdays = patch.weekdays !== undefined ? patch.weekdays : (repeat === 'weekly' ? cur.weekdays : 0);
  const endDay = patch.endDay !== undefined ? patch.endDay : (repeat === 'none' ? null : fallbackEnd);
  return {
    id: cur.id, title: patch.title ?? cur.title, subject: patch.subject ?? cur.subject,
    detail: patch.detail ?? cur.detail, repeat, weekdays, startDay, endDay, sort: cur.sort,
  };
};

const cappedEnd = (cur: TaskSeries, d: string): string => {
  const before = prevDay(d);
  return cur.endDay !== null && cur.endDay < before ? cur.endDay : before;
};

const editDayCopy = (series: readonly TaskSeries[], days: readonly TaskDayRecord[], target: TaskSeries, d: string, patch: TaskPatch, newId: string): ChangeResult => {
  const created: TaskSeries = {
    id: newId, title: patch.title ?? target.title, subject: patch.subject ?? target.subject,
    detail: patch.detail ?? target.detail, repeat: 'none', weekdays: 0, startDay: d, endDay: null, sort: target.sort,
  };
  const oldRec = findDay(days, target.id, d);
  const tombstone = emptySkipped(target.id, d);
  const carried = hasRecord(oldRec) ? { ...oldRec!, seriesId: newId, skipped: false } : undefined;
  const nextDays = carried ? upsertDay(upsertDay(days, tombstone), carried) : upsertDay(days, tombstone);
  const ops: ChangeOp[] = [
    { kind: 'upsert_series', series: created },
    { kind: 'upsert_day', record: tombstone },
    ...(carried ? [{ kind: 'upsert_day' as const, record: carried }] : []),
  ];
  return { ok: true, activeId: newId, series: [...series, created], days: nextDays, ops };
};

const moveOneOffDays = (days: readonly TaskDayRecord[], seriesId: string, fromDay: string, toDay: string) =>
  days
    .filter((r) => !(r.seriesId === seriesId && r.day === toDay))
    .map((r) => (r.seriesId === seriesId && r.day === fromDay ? { ...r, day: toDay } : r));

const editInPlace = (series: readonly TaskSeries[], days: readonly TaskDayRecord[], target: TaskSeries, d: string, patch: TaskPatch): ChangeResult => {
  const next = mergeFields(target, patch, patch.startDay ?? target.startDay, target.endDay);
  if (!isValidRule(next)) return fail('bad_request');
  const moving = target.repeat === 'none' && next.repeat === 'none' && d !== next.startDay;
  const nextDays = moving ? moveOneOffDays(days, target.id, d, next.startDay) : days;
  const ops: ChangeOp[] = [
    { kind: 'upsert_series', series: next },
    ...(moving ? [{ kind: 'move_one_off_day' as const, seriesId: target.id, fromDay: d, toDay: next.startDay }] : []),
  ];
  return { ok: true, activeId: target.id, series: replaceSeries(series, next), days: nextDays, ops };
};

const editSplit = (series: readonly TaskSeries[], days: readonly TaskDayRecord[], target: TaskSeries, d: string, patch: TaskPatch, newId: string): ChangeResult => {
  if (patch.startDay !== undefined && patch.startDay !== d) return fail('bad_request');
  const fallbackEnd = target.endDay !== null && target.endDay >= d ? target.endDay : null;
  const created: TaskSeries = { ...mergeFields(target, patch, d, fallbackEnd), id: newId, sort: target.sort };
  if (!isValidRule(created)) return fail('bad_request');
  const shortened: TaskSeries = { ...target, endDay: cappedEnd(target, d) };
  const nextDays = days.map((r) => (r.seriesId === target.id && r.day >= d ? { ...r, seriesId: newId } : r));
  const ops: ChangeOp[] = [
    { kind: 'upsert_series', series: shortened },
    { kind: 'upsert_series', series: created },
    { kind: 'move_days_onward', fromSeriesId: target.id, toSeriesId: newId, fromDay: d },
  ];
  return { ok: true, activeId: newId, series: [...replaceSeries(series, shortened), created], days: nextDays, ops };
};

export const editTask = (
  series: readonly TaskSeries[],
  days: readonly TaskDayRecord[],
  req: { id: string; day: string; scope: TaskScope; patch: TaskPatch; newId: string },
): ChangeResult => {
  const target = series.find((s) => s.id === req.id);
  if (!target || !isTaskOnDay(target, req.day, findDay(days, req.id, req.day))) return fail('not_on_day');
  if (req.scope === 'day' && hasSchedulePatch(req.patch)) return fail('bad_request');
  if (target.repeat === 'none') return editInPlace(series, days, target, req.day, req.patch);
  if (req.scope === 'day') return editDayCopy(series, days, target, req.day, req.patch, req.newId);
  return req.day <= target.startDay
    ? editInPlace(series, days, target, req.day, req.patch)
    : editSplit(series, days, target, req.day, req.patch, req.newId);
};

const skipSingleDay = (series: readonly TaskSeries[], days: readonly TaskDayRecord[], id: string, d: string): ChangeResult => {
  const existing = findDay(days, id, d);
  const record = existing ? { ...existing, skipped: true } : emptySkipped(id, d);
  return { ok: true, activeId: id, series, days: upsertDay(days, record), ops: [{ kind: 'upsert_day', record }] };
};

const skipOnward = (series: readonly TaskSeries[], days: readonly TaskDayRecord[], target: TaskSeries, d: string): ChangeResult => {
  const shortened: TaskSeries = { ...target, endDay: cappedEnd(target, d) };
  const nextDays = days.map((r) => (r.seriesId === target.id && r.day >= d ? { ...r, skipped: true } : r));
  const ops: ChangeOp[] = [
    { kind: 'upsert_series', series: shortened },
    { kind: 'skip_days_onward', seriesId: target.id, fromDay: d },
  ];
  return { ok: true, activeId: target.id, series: replaceSeries(series, shortened), days: nextDays, ops };
};

export const deleteTask = (
  series: readonly TaskSeries[],
  days: readonly TaskDayRecord[],
  req: { id: string; day: string; scope: TaskScope },
): ChangeResult => {
  const target = series.find((s) => s.id === req.id);
  if (!target || !isTaskOnDay(target, req.day, findDay(days, req.id, req.day))) return fail('not_on_day');
  return target.repeat === 'none' || req.scope === 'day'
    ? skipSingleDay(series, days, target.id, req.day)
    : skipOnward(series, days, target, req.day);
};
