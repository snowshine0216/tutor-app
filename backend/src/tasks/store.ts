// SQLite persistence for task series, per-day records and task photo links. Never logs titles or notes.
import { newId } from '../brain/call';
import type { FigureFeature } from '../figures/feature';
import { takeTaskOrphanFiles } from '../photos/cleanup';
import type { Db } from '../store/db';
import { deleteTask, editTask, type ChangeError, type TaskFacts, type TaskPatch, type TaskScope } from './change';
import { effectiveDestDay } from './change-helpers';
import { resolveClientId, saveCreateId, saveEditId } from './idempotency';
import { applyOp, upsertDaySql, upsertSeriesSql } from './store-ops';
import { planDayWrite, type DayWriteMeta } from './versions';
import { dayRange, hasVisibleDay, isTaskOnDay, maskToWeekdays, type TaskDayRecord, type TaskDifficulty, type TaskRepeat, type TaskSeries, type TaskSubject } from './days';
import { editKeepsVisibleDay, loadSeriesDays, loadSeriesPhotoDays, toDay as dayFromRow } from './visibility';
import { hasTaskPhoto, listTaskPhotos, listTaskPhotosInRange, type TaskPhotoOut } from './photos';

type Raw = Record<string, string | number | null>;
type TaskSeriesOut = Omit<TaskSeries, 'weekdays'> & { weekdays: number[] };
type TaskOnDayOut = Omit<TaskSeriesOut, 'sort'> & {
  done: boolean; minutes: number | null; difficulty: TaskDifficulty | null; note: string;
  photos: TaskPhotoOut[]; noteMerged?: boolean; noteOther?: string; stale?: ('done' | 'minutes' | 'difficulty' | 'note')[];
};
type DayPatch = { done?: boolean; minutes?: number | null; difficulty?: TaskDifficulty | null; note?: string };
export type StoreOutcome<T> =
  | { ok: true; value: T }
  | { ok: false; code: 'not_found' | ChangeError }
  | { ok: false; code: 'too_long'; note: string };

const seriesFromRow = (r: Raw): TaskSeries => ({
  id: String(r.id), title: String(r.title), subject: String(r.subject) as TaskSubject,
  detail: String(r.detail), repeat: String(r.repeat) as TaskRepeat, weekdays: Number(r.weekdays),
  startDay: String(r.start_day), endDay: r.end_day === null ? null : String(r.end_day), sort: Number(r.sort),
});

const toSeriesOut = (s: TaskSeries): TaskSeriesOut => ({ ...s, weekdays: maskToWeekdays(s.weekdays) });
const toTaskOut = (s: TaskSeries, r: TaskDayRecord | undefined, photos: TaskPhotoOut[]): TaskOnDayOut => ({
  id: s.id, title: s.title, subject: s.subject, detail: s.detail, repeat: s.repeat,
  weekdays: maskToWeekdays(s.weekdays), startDay: s.startDay, endDay: s.endDay,
  done: r?.done ?? false, minutes: r?.minutes ?? null, difficulty: r?.difficulty ?? null, note: r?.note ?? '', photos,
});

export const inTaskTx = <T,>(db: Db, fn: () => T): T => {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
};

export const getTaskSeries = (db: Db, id: string): TaskSeries | undefined => {
  const row = db.prepare('SELECT id, title, subject, detail, repeat, weekdays, start_day, end_day, sort FROM task_series WHERE id = ?').get(id) as Raw | undefined;
  return row ? seriesFromRow(row) : undefined;
};

export const getTaskDay = (db: Db, seriesId: string, day: string): TaskDayRecord | undefined => {
  const row = db.prepare('SELECT series_id, day, done, minutes, difficulty, note, skipped FROM task_days WHERE series_id = ? AND day = ?').get(seriesId, day) as Raw | undefined;
  return row ? dayFromRow(row) : undefined;
};

const loadFacts = (db: Db, target: TaskSeries, day: string, destDay?: string): TaskFacts => {
  const id = target.id;
  const earliest = db.prepare(`SELECT MIN(day) AS d FROM (
    SELECT day FROM task_days WHERE series_id = ? UNION SELECT day FROM task_photos WHERE series_id = ?
  )`).get(id, id) as { d: string | null };
  const others = db.prepare(`SELECT COUNT(*) AS n FROM (
    SELECT day FROM task_days WHERE series_id = ? AND day != ? AND skipped = 0
    UNION SELECT day FROM task_photos WHERE series_id = ? AND day != ?
  )`).get(id, day, id, day) as { n: number };
  const eff = effectiveDestDay(target, day, destDay);
  const checkDest = eff && eff !== day ? eff : undefined;
  const destRecord = checkDest ? getTaskDay(db, id, checkDest) : undefined;
  const destHasPhoto = checkDest ? hasTaskPhoto(db, id, checkDest) : false;
  return { earliestDay: earliest.d, otherActiveLines: Number(others.n), targetHasPhoto: hasTaskPhoto(db, id, day), destRecord, destHasPhoto };
};

export const listTasksInRange = (db: Db, from: string, to: string): { days: { day: string; tasks: TaskOnDayOut[] }[] } => {
  const series = (db.prepare('SELECT id, title, subject, detail, repeat, weekdays, start_day, end_day, sort FROM task_series ORDER BY sort, id').all() as Raw[]).map(seriesFromRow);
  const rows = (db.prepare('SELECT series_id, day, done, minutes, difficulty, note, skipped FROM task_days WHERE day >= ? AND day <= ?').all(from, to) as Raw[]).map(dayFromRow);
  const byKey = new Map(rows.map((r) => [`${r.seriesId}:${r.day}`, r]));
  const photosByKey = listTaskPhotosInRange(db, from, to);
  const days = dayRange(from, to).map((day) => ({
    day,
    tasks: series
      .filter((s) => isTaskOnDay(s, day, byKey.get(`${s.id}:${day}`), (photosByKey.get(`${s.id}:${day}`)?.length ?? 0) > 0))
      .map((s) => toTaskOut(s, byKey.get(`${s.id}:${day}`), photosByKey.get(`${s.id}:${day}`) ?? [])),
  }));
  return { days };
};

export const createTaskSeries = (db: Db, input: Omit<TaskSeries, 'id' | 'sort'>, clientId?: string): StoreOutcome<TaskSeriesOut> =>
  inTaskTx(db, () => {
    const idemp = resolveClientId<TaskSeriesOut>(db, 'create', clientId, { ...input }, (id) => Boolean(getTaskSeries(db, id)));
    if (idemp.hit) return idemp.hit;
    if (!hasVisibleDay(input, input.startDay, [], new Set())) return { ok: false, code: 'no_days' };
    const max = db.prepare('SELECT COALESCE(MAX(sort), 0) AS m FROM task_series').get() as { m: number };
    const created: TaskSeries = { ...input, id: clientId ?? newId(), sort: Number(max.m) + 1 };
    upsertSeriesSql(db, created);
    const out = toSeriesOut(created);
    if (clientId) saveCreateId(db, clientId, idemp.fp, out);
    return { ok: true, value: out };
  });

export const applyEditTask = (db: Db, id: string, day: string, scope: TaskScope, patch: TaskPatch, clientNewId?: string): StoreOutcome<{ id: string }> =>
  inTaskTx(db, () => {
    const idemp = resolveClientId<{ id: string }>(db, 'edit', clientNewId, { id, day, scope, ...patch }, (cid) => Boolean(getTaskSeries(db, cid)));
    if (idemp.hit) return idemp.hit;
    const target = getTaskSeries(db, id);
    if (!target) return { ok: false, code: 'not_found' };
    const rec = getTaskDay(db, id, day);
    const res = editTask([target], rec ? [rec] : [], { id, day, scope, patch, newId: clientNewId ?? newId(), facts: loadFacts(db, target, day, patch.startDay) });
    if (!res.ok) return res;
    if (!editKeepsVisibleDay(res, target, day, scope, loadSeriesDays(db, id), loadSeriesPhotoDays(db, id))) return { ok: false, code: 'no_days' };
    res.ops.forEach((op) => applyOp(db, op));
    if (clientNewId) saveEditId(db, clientNewId, idemp.fp, { id: res.activeId });
    return { ok: true, value: { id: res.activeId } };
  });

export const applyDeleteTask = (
  db: Db,
  feature: FigureFeature,
  id: string,
  day: string,
  scope: TaskScope,
): StoreOutcome<{ deleted: true; orphans: string[] }> =>
  inTaskTx(db, () => {
    const target = getTaskSeries(db, id);
    if (!target) return { ok: false, code: 'not_found' };
    const rec = getTaskDay(db, id, day);
    const res = deleteTask([target], rec ? [rec] : [], { id, day, scope, hasPhoto: hasTaskPhoto(db, id, day) });
    if (!res.ok) return res;
    const dropped = res.ops.flatMap((op) => applyOp(db, op));
    const orphans = takeTaskOrphanFiles(db, feature, dropped);
    return { ok: true, value: { deleted: true, orphans } };
  });

const nextDayRecord = (id: string, day: string, existing: TaskDayRecord | undefined, p: DayPatch): TaskDayRecord => ({
  seriesId: id, day,
  done: p.done !== undefined ? p.done : (existing?.done ?? false),
  minutes: p.minutes !== undefined ? p.minutes : (existing?.minutes ?? null),
  difficulty: p.difficulty !== undefined ? p.difficulty : (existing?.difficulty ?? null),
  note: p.note !== undefined ? p.note : (existing?.note ?? ''),
  skipped: existing?.skipped ?? false,
});

const formatPutDay = (target: TaskSeries, next: TaskDayRecord, photos: TaskPhotoOut[], plan: { noteMerged: boolean; noteOther?: string; stale: ('done' | 'minutes' | 'difficulty' | 'note')[] }): TaskOnDayOut => ({
  ...toTaskOut(target, next, photos),
  ...(plan.noteMerged ? { noteMerged: true } : {}),
  ...(plan.noteOther !== undefined ? { noteOther: plan.noteOther } : {}),
  ...(plan.stale.length ? { stale: plan.stale } : {}),
});

export const putTaskDay = (db: Db, id: string, day: string, patch: DayPatch, meta: DayWriteMeta = {}): StoreOutcome<TaskOnDayOut> =>
  inTaskTx(db, () => {
    const target = getTaskSeries(db, id);
    if (!target) return { ok: false, code: 'not_found' };
    const existing = getTaskDay(db, id, day);
    const photos = listTaskPhotos(db, id, day);
    if (!(existing && !existing.skipped) && !isTaskOnDay(target, day, existing, photos.length > 0)) return { ok: false, code: 'not_on_day' };
    const plan = planDayWrite(db, id, day, existing?.note ?? '', patch, meta);
    if (!plan.ok) return plan;
    const next = nextDayRecord(id, day, existing, plan.applied);
    if (plan.changed) { upsertDaySql(db, next); plan.commit(); }
    return { ok: true, value: formatPutDay(target, next, photos, plan) };
  });
