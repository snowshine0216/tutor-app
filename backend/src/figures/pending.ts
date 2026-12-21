// T107 review #7: an attempt saved while its occurrence's crop was still uploading. The save records it missing and
// registers it here; the upload that then completes for that exact occurrence links it, in one transaction, once.
import type { Db } from '../store/db';

type Crop = { id: string; hash: string; scope: string; n: number };

export const markPending = (db: Db, attemptId: string, scope: string, occ: number): void => {
  db.prepare('INSERT OR REPLACE INTO figure_pending (attempt_id, scope, occ) VALUES (?,?,?)').run(attemptId, scope, occ);
};

// Any real link or explicit missing decision settles the attempt: it is no longer waiting for an upload.
export const clearPending = (db: Db, attemptId: string): void => {
  db.prepare('DELETE FROM figure_pending WHERE attempt_id=?').run(attemptId);
};

// Runs in the staging transaction. Only attempts waiting on this scope and occurrence, and still active, are touched.
export const reconcilePending = (db: Db, crop: Crop): number => {
  const waiting = db.prepare(`SELECT p.attempt_id AS id FROM figure_pending p WHERE p.scope=? AND p.occ=?
    AND NOT EXISTS (SELECT 1 FROM deleted_attempts d WHERE d.id=p.attempt_id)`).all(crop.scope, crop.n) as { id: string }[];
  waiting.forEach(({ id }) => {
    db.prepare('UPDATE attempt_figures SET figure_id=?, hash=?, missing=0 WHERE attempt_id=?').run(crop.id, crop.hash, id);
    clearPending(db, id);
  });
  return waiting.length;
};
