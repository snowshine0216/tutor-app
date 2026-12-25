// Read-only photo lookups (P7/P8): never write or delete anything.
import type { Db } from '../store/db';
import { photoUrl, validPhotoName } from './store';

type PhotoRow = { attempt_id: string; file: string };

const photoMapFor = (db: Db, ids: readonly string[]): Map<string, string> => {
  if (!ids.length) return new Map();
  const marks = ids.map(() => '?').join(',');
  const rows = db.prepare(`
    SELECT attempt_id, file FROM attempt_photos
    WHERE origin IN ('sheet', 'parent') AND attempt_id IN (${marks})
  `).all(...ids) as PhotoRow[];
  return new Map(rows.filter((r) => validPhotoName(r.file)).map((r) => [r.attempt_id, r.file]));
};

export const attachPhotos = <T extends { id: string }>(db: Db, rows: readonly T[]): (T & { photo?: { url: string } })[] => {
  const photos = photoMapFor(db, rows.map((r) => r.id));
  return rows.map((row) => {
    const file = photos.get(row.id);
    return file ? { ...row, photo: { url: photoUrl(file) } } : { ...row };
  });
};

export const isPhotoServed = (db: Db, name: string): boolean => {
  if (!validPhotoName(name)) return false;
  const row = db.prepare(`
    SELECT 1 AS ok FROM attempt_photos p
    WHERE p.file = ? AND p.origin IN ('sheet', 'parent')
      AND NOT EXISTS (SELECT 1 FROM deleted_attempts d WHERE d.id = p.attempt_id)
    LIMIT 1
  `).get(name);
  return Boolean(row);
};
