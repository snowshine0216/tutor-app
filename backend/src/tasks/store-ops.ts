// SQLite apply helpers for task series/day/photo ChangeOps.
import type { Db } from '../store/db';
import type { ChangeOp } from './change';
import type { TaskDayRecord, TaskSeries } from './days';
import { dropTaskPhotosDay, dropTaskPhotosOnward, moveTaskPhotosDay, moveTaskPhotosOnward } from './photos';

export const upsertSeriesSql = (db: Db, s: TaskSeries) =>
  db.prepare(`INSERT INTO task_series (id, title, subject, detail, repeat, weekdays, start_day, end_day, sort) VALUES (?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET title=excluded.title, subject=excluded.subject, detail=excluded.detail,
      repeat=excluded.repeat, weekdays=excluded.weekdays, start_day=excluded.start_day, end_day=excluded.end_day, sort=excluded.sort`)
    .run(s.id, s.title, s.subject, s.detail, s.repeat, s.weekdays, s.startDay, s.endDay, s.sort);

export const upsertDaySql = (db: Db, r: TaskDayRecord) =>
  db.prepare(`INSERT INTO task_days (series_id, day, done, minutes, difficulty, note, skipped) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(series_id, day) DO UPDATE SET done=excluded.done, minutes=excluded.minutes,
      difficulty=excluded.difficulty, note=excluded.note, skipped=excluded.skipped`)
    .run(r.seriesId, r.day, Number(r.done), r.minutes, r.difficulty, r.note, Number(r.skipped));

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

export const applyOp = (db: Db, op: ChangeOp): string[] => {
  if (op.kind === 'upsert_series') { upsertSeriesSql(db, op.series); return []; }
  if (op.kind === 'upsert_day') { upsertDaySql(db, op.record); return []; }
  if (op.kind === 'delete_day') { db.prepare('DELETE FROM task_days WHERE series_id = ? AND day = ?').run(op.seriesId, op.day); return []; }
  if (op.kind === 'move_one_off_day') { db.prepare('UPDATE task_days SET day = ? WHERE series_id = ? AND day = ?').run(op.toDay, op.seriesId, op.fromDay); return []; }
  if (op.kind === 'move_days_onward') { applyMoveDaysOnward(db, op.fromSeriesId, op.toSeriesId, op.fromDay, op.excludeDay); return []; }
  if (op.kind === 'skip_days_onward') { db.prepare('UPDATE task_days SET skipped = 1 WHERE series_id = ? AND day >= ?').run(op.seriesId, op.fromDay); return []; }
  return applyPhotoOp(db, op);
};
