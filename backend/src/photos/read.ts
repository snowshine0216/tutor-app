// Read-only photo lookups (P7/P8): never write or delete anything.
import { OFF, type FigureFeature } from '../figures/feature';
import type { Db } from '../store/db';
import { isPhotoFileUsed } from './cleanup';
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

export const isPhotoServed = (db: Db, name: string, feature: FigureFeature = OFF): boolean =>
  isPhotoFileUsed(db, name, 'active', undefined, feature);
