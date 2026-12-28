// SQLite persistence for task worksheet photos (content-addressed in <dataDir>/photos/).
import type { FigureFeature } from '../figures/feature';
import { isPhotoFileUsed, takeTaskOrphanFiles } from '../photos/cleanup';
import { photoUrl, removePhotosSafe, validPhotoName } from '../photos/store';
import type { Db } from '../store/db';

export const MAX_TASK_PHOTOS = 6;
export type TaskPhotoOut = { name: string; url: string };

const toOut = (file: string): TaskPhotoOut => ({ name: file, url: photoUrl(file) });

export const listTaskPhotos = (db: Db, seriesId: string, day: string): TaskPhotoOut[] =>
  (db.prepare('SELECT file FROM task_photos WHERE series_id = ? AND day = ? ORDER BY added, rowid').all(seriesId, day) as { file: string }[])
    .filter((r) => validPhotoName(r.file))
    .map((r) => toOut(r.file));

export const listTaskPhotosInRange = (db: Db, from: string, to: string): Map<string, TaskPhotoOut[]> => {
  const rows = db.prepare('SELECT series_id, day, file FROM task_photos WHERE day >= ? AND day <= ? ORDER BY added, rowid').all(from, to) as { series_id: string; day: string; file: string }[];
  return rows.reduce((map, r) => {
    if (!validPhotoName(r.file)) return map;
    const key = `${r.series_id}:${r.day}`;
    const list = map.get(key) ?? [];
    map.set(key, [...list, toOut(r.file)]);
    return map;
  }, new Map<string, TaskPhotoOut[]>());
};

export const hasTaskPhoto = (db: Db, seriesId: string, day: string): boolean =>
  Boolean(db.prepare('SELECT 1 AS ok FROM task_photos WHERE series_id = ? AND day = ? LIMIT 1').get(seriesId, day));

export const hasTaskPhotoFile = (db: Db, seriesId: string, day: string, file: string): boolean =>
  Boolean(db.prepare('SELECT 1 AS ok FROM task_photos WHERE series_id = ? AND day = ? AND file = ? LIMIT 1').get(seriesId, day, file));

export const countTaskPhotos = (db: Db, seriesId: string, day: string): number =>
  Number((db.prepare('SELECT COUNT(*) AS n FROM task_photos WHERE series_id = ? AND day = ?').get(seriesId, day) as { n: number }).n);

export const moveTaskPhotosDay = (db: Db, fromSeriesId: string, fromDay: string, toSeriesId: string, toDay: string): void => {
  if (fromSeriesId === toSeriesId && fromDay === toDay) return;
  const rows = db.prepare('SELECT file, added FROM task_photos WHERE series_id = ? AND day = ? ORDER BY added, rowid').all(fromSeriesId, fromDay) as { file: string; added: number }[];
  const ins = db.prepare('INSERT OR IGNORE INTO task_photos (series_id, day, file, added) VALUES (?, ?, ?, ?)');
  rows.forEach((r) => ins.run(toSeriesId, toDay, r.file, r.added));
  db.prepare('DELETE FROM task_photos WHERE series_id = ? AND day = ?').run(fromSeriesId, fromDay);
};

export const moveTaskPhotosOnward = (db: Db, fromSeriesId: string, toSeriesId: string, fromDay: string, excludeDay?: string): void => {
  if (excludeDay) {
    db.prepare('UPDATE task_photos SET series_id = ? WHERE series_id = ? AND day >= ? AND day != ?').run(toSeriesId, fromSeriesId, fromDay, excludeDay);
    return;
  }
  db.prepare('UPDATE task_photos SET series_id = ? WHERE series_id = ? AND day >= ?').run(toSeriesId, fromSeriesId, fromDay);
};

export const dropTaskPhotosDay = (db: Db, seriesId: string, day: string): string[] => {
  const files = (db.prepare('SELECT file FROM task_photos WHERE series_id = ? AND day = ?').all(seriesId, day) as { file: string }[]).map((r) => r.file);
  db.prepare('DELETE FROM task_photos WHERE series_id = ? AND day = ?').run(seriesId, day);
  return files;
};

export const dropTaskPhotosOnward = (db: Db, seriesId: string, fromDay: string): string[] => {
  const files = (db.prepare('SELECT file FROM task_photos WHERE series_id = ? AND day >= ?').all(seriesId, fromDay) as { file: string }[]).map((r) => r.file);
  db.prepare('DELETE FROM task_photos WHERE series_id = ? AND day >= ?').run(seriesId, fromDay);
  return files;
};

export const cleanupFailedTaskUpload = (
  db: Db,
  feature: FigureFeature,
  dataDir: string,
  file: string,
  warn: (f: object, m: string) => void,
): void => {
  try {
    if (!isPhotoFileUsed(db, file, 'active', undefined, feature)) removePhotosSafe(dataDir, [file], warn);
  } catch (checkErr) {
    warn({ file, err: (checkErr as Error).message }, 'check uploaded task photo reference failed');
  }
};

export const removeTaskPhotoRow = (
  db: Db,
  feature: FigureFeature,
  seriesId: string,
  day: string,
  file: string,
): { ok: true; photos: TaskPhotoOut[]; orphans: string[] } | { ok: false; code: 'not_found' } => {
  if (!hasTaskPhotoFile(db, seriesId, day, file)) return { ok: false, code: 'not_found' };
  db.prepare('DELETE FROM task_photos WHERE series_id = ? AND day = ? AND file = ?').run(seriesId, day, file);
  const orphans = takeTaskOrphanFiles(db, feature, [file]);
  return { ok: true, photos: listTaskPhotos(db, seriesId, day), orphans };
};
