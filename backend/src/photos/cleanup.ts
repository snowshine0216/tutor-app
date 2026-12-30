// Photo clean-up (P9) and shared reference check across question rows and task_photos.
import { OFF, type FigureFeature } from '../figures/feature';
import { listAttemptsWithSaved } from '../memory/attempts';
import { latestHomework } from '../memory/summary';
import type { Db } from '../store/db';
import { validPhotoName } from './store';

type PhotoRefMode = 'visible' | 'active';

// Shared visibility rule for cleanup (P9) and automatic linking (P5): rows 答题记录 shows, including 只是收藏.
export const visibleIdsOf = (db: Db, feature: FigureFeature = OFF): Set<string> =>
  new Set(latestHomework(listAttemptsWithSaved(db, feature, Number.MAX_SAFE_INTEGER)).map((a) => a.id));

const usedByTask = (db: Db, file: string): boolean =>
  Boolean(db.prepare('SELECT 1 AS ok FROM task_photos WHERE file = ? LIMIT 1').get(file));

const usedByActiveAttempt = (db: Db, file: string): boolean =>
  Boolean(db.prepare(`
    SELECT 1 AS ok FROM attempt_photos p
    WHERE p.file = ? AND p.origin IN ('sheet', 'parent')
      AND NOT EXISTS (SELECT 1 FROM deleted_attempts d WHERE d.id = p.attempt_id)
    LIMIT 1
  `).get(file));

const usedByVisibleAttempt = (db: Db, file: string, visible: Set<string>): boolean =>
  (db.prepare("SELECT attempt_id FROM attempt_photos WHERE file = ? AND origin IN ('sheet', 'parent')").all(file) as { attempt_id: string }[])
    .some((row) => visible.has(row.attempt_id));

// Single answer for "is this file still used": visible (P9) or active (P8) question row, or any task photo line.
export const isPhotoFileUsed = (
  db: Db,
  file: string,
  mode: PhotoRefMode = 'visible',
  visible?: Set<string>,
  feature: FigureFeature = OFF,
): boolean => {
  if (!validPhotoName(file)) return false;
  if (usedByTask(db, file)) return true;
  if (mode === 'active') return usedByActiveAttempt(db, file);
  return usedByVisibleAttempt(db, file, visible ?? visibleIdsOf(db, feature));
};

// Caller deletes the returned names from disk only after its transaction commits.
export const orphanFiles = (
  db: Db,
  feature: FigureFeature,
  candidates: readonly string[],
  mode: PhotoRefMode = 'visible',
): string[] => {
  const unique = [...new Set(candidates.filter(validPhotoName))];
  if (!unique.length) return [];
  const visible = mode === 'visible' ? visibleIdsOf(db, feature) : undefined;
  return unique.filter((file) => !isPhotoFileUsed(db, file, mode, visible, feature));
};

// Task actions only unlink a file when no task line and no active question row names it (never drops hidden check lines).
export const takeTaskOrphanFiles = (db: Db, feature: FigureFeature, candidates: readonly string[]): string[] =>
  orphanFiles(db, feature, candidates, 'active');

// Also drop every sheet/parent line naming an orphan file so hidden rows cannot carry over a dead picture.
export const takeOrphanFiles = (db: Db, feature: FigureFeature, candidates: readonly string[]): string[] => {
  const orphans = orphanFiles(db, feature, candidates);
  if (!orphans.length) return [];
  const del = db.prepare("DELETE FROM attempt_photos WHERE file = ? AND origin IN ('sheet', 'parent')");
  orphans.forEach((file) => del.run(file));
  return orphans;
};

export const dropAttemptPhotos = (db: Db, feature: FigureFeature, ids: readonly string[]): string[] => {
  if (!ids.length) return [];
  const marks = ids.map(() => '?').join(',');
  const files = (db.prepare(`SELECT file FROM attempt_photos WHERE attempt_id IN (${marks})`).all(...ids) as { file: string }[]).map((r) => r.file);
  db.prepare(`DELETE FROM attempt_photos WHERE attempt_id IN (${marks})`).run(...ids);
  return takeOrphanFiles(db, feature, files);
};
