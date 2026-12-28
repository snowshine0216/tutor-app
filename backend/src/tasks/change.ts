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
  title?: string; subject?: TaskSubject; detail?: string;
  repeat?: TaskRepeat; weekdays?: number; startDay?: string; endDay?: string | null;
};

export type TaskFacts = {
  earliestDay: string | null; otherActiveLines: number;
  targetHasPhoto?: boolean; destRecord?: TaskDayRecord; destHasPhoto?: boolean;
};

export type ChangeError = 'bad_request' | 'not_on_day';
export type ChangeOp =
  | { kind: 'upsert_series'; series: TaskSeries }
  | { kind: 'upsert_day'; record: TaskDayRecord }
  | { kind: 'move_one_off_day'; seriesId: string; fromDay: string; toDay: string }
  | { kind: 'move_days_onward'; fromSeriesId: string; toSeriesId: string; fromDay: string }
  | { kind: 'skip_days_onward'; seriesId: string; fromDay: string }
  | { kind: 'move_photos_day'; fromSeriesId: string; fromDay: string; toSeriesId: string; toDay: string }
  | { kind: 'move_photos_onward'; fromSeriesId: string; toSeriesId: string; fromDay: string }
  | { kind: 'drop_photos_day'; seriesId: string; day: string }
  | { kind: 'drop_photos_onward'; seriesId: string; fromDay: string };

type ChangeResult =
  | { ok: false; code: ChangeError }
  | { ok: true; activeId: string; series: readonly TaskSeries[]; days: readonly TaskDayRecord[]; ops: readonly ChangeOp[] };

const fail = (code: ChangeError): ChangeResult => ({ ok: false, code });
const hasSchedulePatch = (p: TaskPatch): boolean =>
  p.repeat !== undefined || p.weekdays !== undefined || p.startDay !== undefined || p.endDay !== undefined;
const isDeadRule = (s: TaskSeries): boolean => s.endDay !== null && s.endDay < s.startDay;
const emptySkipped = (seriesId: string, day: string): TaskDayRecord =>
  ({ seriesId, day, done: false, minutes: null, difficulty: null, note: '', skipped: true });
const findDay = (days: readonly TaskDayRecord[], seriesId: string, day: string) =>
  days.find((r) => r.seriesId === seriesId && r.day === day);
const replaceSeries = (list: readonly TaskSeries[], next: TaskSeries) =>
  list.map((s) => (s.id === next.id ? next : s));
const upsertDay = (days: readonly TaskDayRecord[], rec: TaskDayRecord): readonly TaskDayRecord[] =>
  [...days.filter((r) => !(r.seriesId === rec.seriesId && r.day === rec.day)), rec];

const deriveTaskFacts = (days: readonly TaskDayRecord[], id: string, day: string, destDay?: string): TaskFacts => {
  const mine = days.filter((r) => r.seriesId === id);
  const earliestDay = mine.reduce<string | null>((min, r) => (min === null || r.day < min ? r.day : min), null);
  const otherActiveLines = mine.filter((r) => r.day !== day && !r.skipped).length;
  const destRecord = destDay && destDay !== day ? mine.find((r) => r.day === destDay) : undefined;
  return { earliestDay, otherActiveLines, destRecord };
};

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

const ruleAllowed = (next: TaskSeries, cur: TaskSeries, patch: TaskPatch): boolean =>
  isValidRule(next) || (isDeadRule(cur) && !hasSchedulePatch(patch));

const editCopy = (series: readonly TaskSeries[], days: readonly TaskDayRecord[], target: TaskSeries, d: string, destDay: string, patch: TaskPatch, newId: string): ChangeResult => {
  const base = { ...target, repeat: 'none' as const, weekdays: 0, endDay: null };
  const created: TaskSeries = { ...mergeFields(base, patch, destDay, null), id: newId, sort: target.sort };
  if (!isValidRule(created)) return fail('bad_request');
  const oldRec = findDay(days, target.id, d);
  const tombstone = emptySkipped(target.id, d);
  const carried = hasRecord(oldRec) ? { ...oldRec!, seriesId: newId, day: destDay, skipped: false } : undefined;
  const nextDays = carried ? upsertDay(upsertDay(days, tombstone), carried) : upsertDay(days, tombstone);
  const ops: ChangeOp[] = [
    { kind: 'upsert_series', series: created },
    { kind: 'upsert_day', record: tombstone },
    ...(carried ? [{ kind: 'upsert_day' as const, record: carried }] : []),
    { kind: 'move_photos_day', fromSeriesId: target.id, fromDay: d, toSeriesId: newId, toDay: destDay },
  ];
  return { ok: true, activeId: newId, series: [...series, created], days: nextDays, ops };
};

const moveOneOffDays = (days: readonly TaskDayRecord[], seriesId: string, fromDay: string, toDay: string) =>
  days
    .filter((r) => !(r.seriesId === seriesId && r.day === toDay))
    .map((r) => (r.seriesId === seriesId && r.day === fromDay ? { ...r, day: toDay } : r));

const editInPlace = (series: readonly TaskSeries[], days: readonly TaskDayRecord[], target: TaskSeries, d: string, patch: TaskPatch): ChangeResult => {
  const next = mergeFields(target, patch, patch.startDay ?? target.startDay, target.endDay);
  if (!ruleAllowed(next, target, patch)) return fail('bad_request');
  const moving = target.repeat === 'none' && next.repeat === 'none' && d !== next.startDay;
  const nextDays = moving ? moveOneOffDays(days, target.id, d, next.startDay) : days;
  const ops: ChangeOp[] = [
    { kind: 'upsert_series', series: next },
    ...(moving ? [
      { kind: 'move_one_off_day' as const, seriesId: target.id, fromDay: d, toDay: next.startDay },
      { kind: 'move_photos_day' as const, fromSeriesId: target.id, fromDay: d, toSeriesId: target.id, toDay: next.startDay },
    ] : []),
  ];
  return { ok: true, activeId: target.id, series: replaceSeries(series, next), days: nextDays, ops };
};

const editSplit = (series: readonly TaskSeries[], days: readonly TaskDayRecord[], target: TaskSeries, d: string, patch: TaskPatch, newId: string): ChangeResult => {
  if (patch.startDay !== undefined && patch.startDay !== d) return fail('bad_request');
  const dead = isDeadRule(target);
  const newStart = patch.startDay ?? (d < target.startDay && !dead ? target.startDay : d);
  const fallbackEnd = target.endDay !== null && target.endDay >= newStart ? target.endDay : (dead ? target.endDay : null);
  const created: TaskSeries = { ...mergeFields(target, patch, newStart, fallbackEnd), id: newId, sort: target.sort };
  if (!ruleAllowed(created, target, patch)) return fail('bad_request');
  const shortened: TaskSeries = { ...target, endDay: cappedEnd(target, d) };
  const nextDays = days.map((r) => (r.seriesId === target.id && r.day >= d ? { ...r, seriesId: newId } : r));
  const ops: ChangeOp[] = [
    { kind: 'upsert_series', series: shortened },
    { kind: 'upsert_series', series: created },
    { kind: 'move_days_onward', fromSeriesId: target.id, toSeriesId: newId, fromDay: d },
    { kind: 'move_photos_onward', fromSeriesId: target.id, toSeriesId: newId, fromDay: d },
  ];
  return { ok: true, activeId: newId, series: [...replaceSeries(series, shortened), created], days: nextDays, ops };
};

const editOneOff = (series: readonly TaskSeries[], days: readonly TaskDayRecord[], target: TaskSeries, d: string, patch: TaskPatch, newId: string, facts: TaskFacts): ChangeResult => {
  const destDay = patch.startDay ?? d;
  const destBusy = destDay !== d && hasRecord(facts.destRecord, Boolean(facts.destHasPhoto));
  const inPlace = d === target.startDay && facts.otherActiveLines === 0 && !destBusy;
  return inPlace ? editInPlace(series, days, target, d, patch) : editCopy(series, days, target, d, destDay, patch, newId);
};

export const editTask = (
  series: readonly TaskSeries[],
  days: readonly TaskDayRecord[],
  req: { id: string; day: string; scope: TaskScope; patch: TaskPatch; newId: string; facts?: TaskFacts },
): ChangeResult => {
  const target = series.find((s) => s.id === req.id);
  const facts = req.facts ?? deriveTaskFacts(days, req.id, req.day, req.patch.startDay);
  if (!target || !isTaskOnDay(target, req.day, findDay(days, req.id, req.day), Boolean(facts.targetHasPhoto))) return fail('not_on_day');
  if (req.scope === 'day' && hasSchedulePatch(req.patch)) return fail('bad_request');
  if (target.repeat === 'none') return editOneOff(series, days, target, req.day, req.patch, req.newId, facts);
  if (req.scope === 'day') return editCopy(series, days, target, req.day, req.day, req.patch, req.newId);
  const noEarlier = facts.earliestDay === null || facts.earliestDay >= req.day;
  return req.day <= target.startDay && noEarlier
    ? editInPlace(series, days, target, req.day, req.patch)
    : editSplit(series, days, target, req.day, req.patch, req.newId);
};

const skipSingleDay = (series: readonly TaskSeries[], days: readonly TaskDayRecord[], id: string, d: string): ChangeResult => {
  const existing = findDay(days, id, d);
  const record = existing ? { ...existing, skipped: true } : emptySkipped(id, d);
  const ops: ChangeOp[] = [{ kind: 'upsert_day', record }, { kind: 'drop_photos_day', seriesId: id, day: d }];
  return { ok: true, activeId: id, series, days: upsertDay(days, record), ops };
};

const skipOnward = (series: readonly TaskSeries[], days: readonly TaskDayRecord[], target: TaskSeries, d: string): ChangeResult => {
  const shortened: TaskSeries = { ...target, endDay: cappedEnd(target, d) };
  const nextDays = days.map((r) => (r.seriesId === target.id && r.day >= d ? { ...r, skipped: true } : r));
  const ops: ChangeOp[] = [
    { kind: 'upsert_series', series: shortened },
    { kind: 'skip_days_onward', seriesId: target.id, fromDay: d },
    { kind: 'drop_photos_onward', seriesId: target.id, fromDay: d },
  ];
  return { ok: true, activeId: target.id, series: replaceSeries(series, shortened), days: nextDays, ops };
};

export const deleteTask = (
  series: readonly TaskSeries[],
  days: readonly TaskDayRecord[],
  req: { id: string; day: string; scope: TaskScope; hasPhoto?: boolean },
): ChangeResult => {
  const target = series.find((s) => s.id === req.id);
  if (!target || !isTaskOnDay(target, req.day, findDay(days, req.id, req.day), Boolean(req.hasPhoto))) return fail('not_on_day');
  return req.scope === 'day'
    ? skipSingleDay(series, days, target.id, req.day)
    : skipOnward(series, days, target, req.day);
};
