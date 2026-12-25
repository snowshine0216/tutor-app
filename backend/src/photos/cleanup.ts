// Photo clean-up (P9): return files no visible row (latestHomework across all attempts) still uses.
import type { FigureFeature } from '../figures/feature';
import { listAttempts } from '../memory/attempts';
import { latestHomework } from '../memory/summary';
import type { Db } from '../store/db';
import { validPhotoName } from './store';

const visibleIdsOf = (db: Db, feature: FigureFeature): Set<string> =>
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

export const dropAttemptPhotos = (db: Db, feature: FigureFeature, ids: readonly string[]): string[] => {
  if (!ids.length) return [];
  const marks = ids.map(() => '?').join(',');
  const files = (db.prepare(`SELECT file FROM attempt_photos WHERE attempt_id IN (${marks})`).all(...ids) as { file: string }[]).map((r) => r.file);
  db.prepare(`DELETE FROM attempt_photos WHERE attempt_id IN (${marks})`).run(...ids);
  return orphanFiles(db, feature, files);
};
