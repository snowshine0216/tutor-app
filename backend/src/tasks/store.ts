// SQLite persistence for task series, per-day records and task photo links. Never logs titles or notes.
import { newId } from '../brain/call';
import type { FigureFeature } from '../figures/feature';
import { takeTaskOrphanFiles } from '../photos/cleanup';
import type { Db } from '../store/db';
import { deleteTask, editTask, type ChangeError, type ChangeOp, type TaskFacts, type TaskPatch, type TaskScope } from './change';
import { effectiveDestDay } from './change-helpers';
import { dayRange, hasVisibleDay, isTaskOnDay, maskToWeekdays, type TaskDayRecord, type TaskDifficulty, type TaskRepeat, type TaskSeries, type TaskSubject } from './days';
import { editKeepsVisibleDay, loadSeriesDays, loadSeriesPhotoDays, toDay as dayFromRow } from './visibility';
import {
  dropTaskPhotosDay, dropTaskPhotosOnward, hasTaskPhoto, listTaskPhotos, listTaskPhotosInRange,
  moveTaskPhotosDay, moveTaskPhotosOnward, type TaskPhotoOut,
} from './photos';

type Raw = Record<string, string | number | null>;
type TaskSeriesOut = Omit<TaskSeries, 'weekdays'> & { weekdays: number[] };
type TaskOnDayOut = Omit<TaskSeriesOut, 'sort'> & {
  done: boolean; minutes: number | null; difficulty: TaskDifficulty | null; note: string; photos: TaskPhotoOut[];
};
type DayPatch = { done?: boolean; minutes?: number | null; difficulty?: TaskDifficulty | null; note?: string };
export type StoreOutcome<T> = { ok: true; value: T } | { ok: false; code: 'not_found' | ChangeError };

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

const upsertSeriesSql = (db: Db, s: TaskSeries) =>
  db.prepare(`INSERT INTO task_series (id, title, subject, detail, repeat, weekdays, start_day, end_day, sort) VALUES (?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET title=excluded.title, subject=excluded.subject, detail=excluded.detail,
      repeat=excluded.repeat, weekdays=excluded.weekdays, start_day=excluded.start_day, end_day=excluded.end_day, sort=excluded.sort`)
    .run(s.id, s.title, s.subject, s.detail, s.repeat, s.weekdays, s.startDay, s.endDay, s.sort);

const upsertDaySql = (db: Db, r: TaskDayRecord) =>
  db.prepare(`INSERT INTO task_days (series_id, day, done, minutes, difficulty, note, skipped) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(series_id, day) DO UPDATE SET done=excluded.done, minutes=excluded.minutes,
      difficulty=excluded.difficulty, note=excluded.note, skipped=excluded.skipped`)
    .run(r.seriesId, r.day, Number(r.done), r.minutes, r.difficulty, r.note, Number(r.skipped));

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

const applyPhotoOp = (db: Db, op: ChangeOp): string[] => {
  if (op.kind === 'move_photos_day') { moveTaskPhotosDay(db, op.fromSeriesId, op.fromDay, op.toSeriesId, op.toDay); return []; }
  if (op.kind === 'move_photos_onward') { moveTaskPhotosOnward(db, op.fromSeriesId, op.toSeriesId, op.fromDay, op.excludeDay); return []; }
  if (op.kind === 'drop_photos_day') return dropTaskPhotosDay(db, op.seriesId, op.day);
  if (op.kind === 'drop_photos_onward') return dropTaskPhotosOnward(db, op.seriesId, op.fromDay);
  return [];
};

const applyMoveDaysOnward = (db: Db, fromId: string, toId: string, fromDay: string, excludeDay?: string): void => {
  if (excludeDay) {
    db.prepare('UPDATE task_days SET series_id = ? WHERE series_id = ? AND day >= ? AND day != ?').run(toId, fromId, fromDay, excludeDay);
    return;
  }
  db.prepare('UPDATE task_days SET series_id = ? WHERE series_id = ? AND day >= ?').run(toId, fromId, fromDay);
};

const applyOp = (db: Db, op: ChangeOp): string[] => {
  if (op.kind === 'upsert_series') { upsertSeriesSql(db, op.series); return []; }
  if (op.kind === 'upsert_day') { upsertDaySql(db, op.record); return []; }
  if (op.kind === 'delete_day') {
    db.prepare('DELETE FROM task_days WHERE series_id = ? AND day = ?').run(op.seriesId, op.day);
    return [];
  }
  if (op.kind === 'move_one_off_day') {
    db.prepare('UPDATE task_days SET day = ? WHERE series_id = ? AND day = ?').run(op.toDay, op.seriesId, op.fromDay);
    return [];
  }
  if (op.kind === 'move_days_onward') { applyMoveDaysOnward(db, op.fromSeriesId, op.toSeriesId, op.fromDay, op.excludeDay); return []; }
  if (op.kind === 'skip_days_onward') {
    db.prepare('UPDATE task_days SET skipped = 1 WHERE series_id = ? AND day >= ?').run(op.seriesId, op.fromDay);
    return [];
  }
  return applyPhotoOp(db, op);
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

export const createTaskSeries = (db: Db, input: Omit<TaskSeries, 'id' | 'sort'>): StoreOutcome<TaskSeriesOut> =>
  inTaskTx(db, () => {
    if (!hasVisibleDay(input, input.startDay, [], new Set())) return { ok: false, code: 'no_days' };
    const max = db.prepare('SELECT COALESCE(MAX(sort), 0) AS m FROM task_series').get() as { m: number };
    const created: TaskSeries = { ...input, id: newId(), sort: Number(max.m) + 1 };
    upsertSeriesSql(db, created);
    return { ok: true, value: toSeriesOut(created) };
  });

export const applyEditTask = (db: Db, id: string, day: string, scope: TaskScope, patch: TaskPatch): StoreOutcome<{ id: string }> =>
  inTaskTx(db, () => {
    const target = getTaskSeries(db, id);
    if (!target) return { ok: false, code: 'not_found' };
    const rec = getTaskDay(db, id, day);
    const facts = loadFacts(db, target, day, patch.startDay);
    const res = editTask([target], rec ? [rec] : [], { id, day, scope, patch, newId: newId(), facts });
    if (!res.ok) return res;
    if (!editKeepsVisibleDay(res, target, day, scope, loadSeriesDays(db, id), loadSeriesPhotoDays(db, id))) {
      return { ok: false, code: 'no_days' };
    }
    res.ops.forEach((op) => applyOp(db, op));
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

export const putTaskDay = (db: Db, id: string, day: string, patch: DayPatch): StoreOutcome<TaskOnDayOut> =>
  inTaskTx(db, () => {
    const target = getTaskSeries(db, id);
    if (!target) return { ok: false, code: 'not_found' };
    const existing = getTaskDay(db, id, day);
    const photos = listTaskPhotos(db, id, day);
    const hasWritableRecord = existing && !existing.skipped;
    if (!hasWritableRecord && !isTaskOnDay(target, day, existing, photos.length > 0)) return { ok: false, code: 'not_on_day' };
    const next: TaskDayRecord = {
      seriesId: id, day,
      done: patch.done !== undefined ? patch.done : (existing?.done ?? false),
      minutes: patch.minutes !== undefined ? patch.minutes : (existing?.minutes ?? null),
      difficulty: patch.difficulty !== undefined ? patch.difficulty : (existing?.difficulty ?? null),
      note: patch.note !== undefined ? patch.note : (existing?.note ?? ''),
      skipped: existing?.skipped ?? false,
    };
    upsertDaySql(db, next);
    return { ok: true, value: toTaskOut(target, next, photos) };
  });
