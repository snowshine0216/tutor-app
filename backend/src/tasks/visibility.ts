// Checks whether a task edit leaves at least one visible day in the changed part before writing.
import type { Db } from '../store/db';
import type { ChangeOp, ChangeResult, TaskScope } from './change-helpers';
import { hasVisibleDay, type TaskDayRecord, type TaskDifficulty, type TaskSeries } from './days';

type Raw = Record<string, string | number | null>;

export const toDay = (r: Raw): TaskDayRecord => ({
  seriesId: String(r.series_id), day: String(r.day), done: Number(r.done) === 1,
  minutes: r.minutes === null ? null : Number(r.minutes),
  difficulty: r.difficulty === null ? null : (String(r.difficulty) as TaskDifficulty),
  note: String(r.note), skipped: Number(r.skipped) === 1,
});

export const loadSeriesDays = (db: Db, id: string): TaskDayRecord[] =>
  (db.prepare('SELECT series_id, day, done, minutes, difficulty, note, skipped FROM task_days WHERE series_id = ?').all(id) as Raw[]).map(toDay);

export const loadSeriesPhotoDays = (db: Db, id: string): Set<string> =>
  new Set((db.prepare('SELECT DISTINCT day FROM task_photos WHERE series_id = ?').all(id) as { day: string }[]).map((r) => r.day));

const moveOneOff = (days: readonly TaskDayRecord[], op: Extract<ChangeOp, { kind: 'move_one_off_day' }>) =>
  days.map((r) => r.seriesId === op.seriesId && r.day === op.fromDay ? { ...r, day: op.toDay } : r);

const applyDayOp = (days: readonly TaskDayRecord[], op: ChangeOp): readonly TaskDayRecord[] => {
  if (op.kind === 'upsert_day') return [...days.filter((r) => !(r.seriesId === op.record.seriesId && r.day === op.record.day)), op.record];
  if (op.kind === 'delete_day') return days.filter((r) => !(r.seriesId === op.seriesId && r.day === op.day));
  if (op.kind === 'move_one_off_day') return moveOneOff(days, op);
  if (op.kind === 'move_days_onward') {
    return days.map((r) => r.seriesId === op.fromSeriesId && r.day >= op.fromDay && r.day !== op.excludeDay ? { ...r, seriesId: op.toSeriesId } : r);
  }
  return days;
};

const activePhotos = (ops: readonly ChangeOp[], photoDays: ReadonlySet<string>, activeId: string, oldId: string): ReadonlySet<string> => {
  if (activeId === oldId) return photoDays;
  const move = ops.find((op) => op.kind === 'move_photos_onward' || op.kind === 'move_photos_day');
  if (!move) return new Set();
  if (move.kind === 'move_photos_day') return photoDays.has(move.fromDay) ? new Set([move.toDay]) : new Set();
  return new Set([...photoDays].filter((d) => d >= move.fromDay && d !== move.excludeDay));
};

export const editKeepsVisibleDay = (
  res: Extract<ChangeResult, { ok: true }>,
  target: TaskSeries,
  day: string,
  scope: TaskScope,
  allDays: readonly TaskDayRecord[],
  photoDays: ReadonlySet<string>,
): boolean => {
  const active = res.series.find((s) => s.id === res.activeId)!;
  const projected = res.ops.reduce(applyDayOp, allDays).filter((r) => r.seriesId === active.id);
  const photos = activePhotos(res.ops, photoDays, active.id, target.id);
  const fromDay = active.repeat === 'none' || scope === 'day' ? active.startDay : day;
  return hasVisibleDay(active, fromDay, projected, photos);
};
