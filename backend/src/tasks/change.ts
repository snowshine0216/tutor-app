// Pure edit and delete transitions for task series and day records. Returns new state and minimal SQL ops.
import {
  cappedEnd,
  deriveTaskFacts,
  effectiveDestDay,
  emptySkipped,
  fail,
  findDay,
  hasSchedulePatch,
  isDeadRule,
  mergeFields,
  removeDay,
  replaceSeries,
  ruleAllowed,
  skipStatus,
  splitFallbackEnd,
  upsertDay,
  type ChangeError,
  type ChangeOp,
  type ChangeResult,
  type TaskFacts,
  type TaskPatch,
  type TaskScope,
} from './change-helpers';
import { hasRecord, isTaskOnDay, isValidRule, type TaskDayRecord, type TaskSeries } from './days';

export type { ChangeError, ChangeOp, TaskFacts, TaskPatch, TaskScope };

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

const moveOneOffOps = (id: string, d: string, toDay: string, dropEmpty: boolean): ChangeOp[] => [
  ...(dropEmpty ? [{ kind: 'delete_day' as const, seriesId: id, day: toDay }] : []),
  { kind: 'move_one_off_day', seriesId: id, fromDay: d, toDay },
  { kind: 'move_photos_day', fromSeriesId: id, fromDay: d, toSeriesId: id, toDay },
];

const moveOneOffDays = (days: readonly TaskDayRecord[], seriesId: string, fromDay: string, toDay: string) =>
  removeDay(days, seriesId, toDay).map((r) => (r.seriesId === seriesId && r.day === fromDay ? { ...r, day: toDay } : r));

const forkOneOffFresh = (series: readonly TaskSeries[], days: readonly TaskDayRecord[], target: TaskSeries, d: string, next: TaskSeries, newId: string): ChangeResult => {
  const shortened: TaskSeries = { ...target, endDay: cappedEnd(target, d) };
  const created: TaskSeries = { ...next, id: newId, sort: target.sort };
  const ops: ChangeOp[] = [{ kind: 'upsert_series', series: shortened }, { kind: 'upsert_series', series: created }];
  return { ok: true, activeId: newId, series: [...replaceSeries(series, shortened), created], days, ops };
};

const editInPlace = (series: readonly TaskSeries[], days: readonly TaskDayRecord[], target: TaskSeries, d: string, patch: TaskPatch, newId: string, facts: TaskFacts): ChangeResult => {
  const next = mergeFields(target, patch, patch.startDay ?? target.startDay, target.endDay);
  if (!ruleAllowed(next, target, patch)) return fail('bad_request');
  const skip = next.repeat === 'none' ? skipStatus(facts, next.startDay, d) : 'none';
  if (target.repeat !== 'none' && skip === 'recorded') return forkOneOffFresh(series, days, target, d, next, newId);
  const moving = target.repeat === 'none' && next.repeat === 'none' && d !== next.startDay;
  const dropEmpty = skip === 'empty';
  const nextDays = moving ? moveOneOffDays(days, target.id, d, next.startDay) : (dropEmpty ? removeDay(days, target.id, next.startDay) : days);
  const extraOps: ChangeOp[] = moving
    ? moveOneOffOps(target.id, d, next.startDay, dropEmpty)
    : (dropEmpty ? [{ kind: 'delete_day', seriesId: target.id, day: next.startDay }] : []);
  return { ok: true, activeId: target.id, series: replaceSeries(series, next), days: nextDays, ops: [{ kind: 'upsert_series', series: next }, ...extraOps] };
};

const splitDays = (days: readonly TaskDayRecord[], oldId: string, newId: string, fromDay: string, dropDay?: string, keepDay?: string) =>
  (dropDay ? removeDay(days, oldId, dropDay) : days)
    .map((r) => (r.seriesId === oldId && r.day >= fromDay && r.day !== keepDay ? { ...r, seriesId: newId } : r));

const editSplit = (series: readonly TaskSeries[], days: readonly TaskDayRecord[], target: TaskSeries, d: string, patch: TaskPatch, newId: string, facts: TaskFacts): ChangeResult => {
  if (patch.startDay !== undefined && patch.startDay !== d) return fail('bad_request');
  const keepStart = d < target.startDay && (!hasSchedulePatch(patch) || !isDeadRule(target));
  const newStart = patch.startDay ?? (keepStart ? target.startDay : d);
  const created: TaskSeries = { ...mergeFields(target, patch, newStart, splitFallbackEnd(target, newStart, patch)), id: newId, sort: target.sort };
  if (!ruleAllowed(created, target, patch)) return fail('bad_request');
  const skip = created.repeat === 'none' ? skipStatus(facts, newStart, d) : 'none';
  const dropDay = skip === 'empty' ? newStart : undefined;
  const excludeDay = skip === 'recorded' ? newStart : undefined;
  const shortened: TaskSeries = { ...target, endDay: cappedEnd(target, d) };
  const ops: ChangeOp[] = [
    { kind: 'upsert_series', series: shortened },
    { kind: 'upsert_series', series: created },
    ...(dropDay ? [{ kind: 'delete_day' as const, seriesId: target.id, day: dropDay }] : []),
    { kind: 'move_days_onward', fromSeriesId: target.id, toSeriesId: newId, fromDay: d, ...(excludeDay ? { excludeDay } : {}) },
    { kind: 'move_photos_onward', fromSeriesId: target.id, toSeriesId: newId, fromDay: d, ...(excludeDay ? { excludeDay } : {}) },
  ];
  return { ok: true, activeId: newId, series: [...replaceSeries(series, shortened), created], days: splitDays(days, target.id, newId, d, dropDay, excludeDay), ops };
};

const editOneOff = (series: readonly TaskSeries[], days: readonly TaskDayRecord[], target: TaskSeries, d: string, patch: TaskPatch, newId: string, facts: TaskFacts): ChangeResult => {
  const destDay = patch.startDay ?? d;
  const destBusy = destDay !== d && hasRecord(facts.destRecord, Boolean(facts.destHasPhoto));
  const inPlace = d === target.startDay && facts.otherActiveLines === 0 && !destBusy;
  return inPlace ? editInPlace(series, days, target, d, patch, newId, facts) : editCopy(series, days, target, d, destDay, patch, newId);
};

export const editTask = (
  series: readonly TaskSeries[],
  days: readonly TaskDayRecord[],
  req: { id: string; day: string; scope: TaskScope; patch: TaskPatch; newId: string; facts?: TaskFacts },
): ChangeResult => {
  const target = series.find((s) => s.id === req.id);
  const facts = req.facts ?? deriveTaskFacts(days, req.id, req.day, effectiveDestDay(target, req.day, req.patch.startDay));
  if (!target || !isTaskOnDay(target, req.day, findDay(days, req.id, req.day), Boolean(facts.targetHasPhoto))) return fail('not_on_day');
  if (req.scope === 'day' && hasSchedulePatch(req.patch)) return fail('bad_request');
  if (target.repeat === 'none') return editOneOff(series, days, target, req.day, req.patch, req.newId, facts);
  if (req.scope === 'day') return editCopy(series, days, target, req.day, req.day, req.patch, req.newId);
  const noEarlier = facts.earliestDay === null || facts.earliestDay >= req.day;
  return req.day <= target.startDay && noEarlier
    ? editInPlace(series, days, target, req.day, req.patch, req.newId, facts)
    : editSplit(series, days, target, req.day, req.patch, req.newId, facts);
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
