// Photo clean-up (P9): return files no visible row (latestHomework across all attempts) still uses.
import { OFF, type FigureFeature } from '../figures/feature';
import { listAttempts } from '../memory/attempts';
import { latestHomework } from '../memory/summary';
import type { Db } from '../store/db';
import { validPhotoName } from './store';

// Shared visibility rule for cleanup (P9) and automatic linking (P5): rows 答题记录 shows.
export const visibleIdsOf = (db: Db, feature: FigureFeature = OFF): Set<string> =>
  new Set(latestHomework(listAttempts(db, feature, Number.MAX_SAFE_INTEGER)).map((a) => a.id));

const hasVisibleHolder = (stmt: ReturnType<Db['prepare']>, visible: Set<string>, file: string): boolean =>
  (stmt.all(file) as { attempt_id: string }[]).some((row) => visible.has(row.attempt_id));

// Caller deletes the returned names from disk only after its transaction commits.
export const orphanFiles = (db: Db, feature: FigureFeature, candidates: readonly string[]): string[] => {
  const unique = [...new Set(candidates.filter(validPhotoName))];
  if (!unique.length) return [];
  const visible = visibleIdsOf(db, feature);
  const stmt = db.prepare("SELECT attempt_id FROM attempt_photos WHERE file = ? AND origin IN ('sheet', 'parent')");
  return unique.filter((file) => !hasVisibleHolder(stmt, visible, file));
};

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
