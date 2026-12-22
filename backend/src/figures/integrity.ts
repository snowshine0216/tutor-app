// A linked crop whose file is gone, short or altered must say missing, not available (T107 review #13). History does the
// cheap check (the file exists and has the recorded size); serving verifies the stored hash. Either way the link is marked
// broken: it keeps its occurrence (so the 补充原图 reattachment can target it), drops the unusable figure row and file.
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from '../store/db';
import { pruneFigures, removeFiles } from './store';

type Row = { id: string; figure?: { available: boolean; url?: string; missing?: boolean; occurrence?: { scope: string; occ: number } } };
type Linked = { id: string; file: string; bytes: number };

const intact = (dataDir: string, f: Linked): boolean => {
  const file = join(dataDir, 'figures', f.file);
  return existsSync(file) && statSync(file).size === f.bytes;
};

// Unlink every attempt that points at this crop, keeping its identity and occurrence; the files go after COMMIT.
const markBroken = (db: Db, dataDir: string, figureId: string): void => {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE attempt_figures SET figure_id=NULL, missing=1 WHERE figure_id=?').run(figureId);
    const files = pruneFigures(db, [figureId]);
    db.exec('COMMIT');
    removeFiles(dataDir, files);
  } catch (e) { db.exec('ROLLBACK'); throw e; }
};

const linked = (db: Db, attemptId: string) => db.prepare(`SELECT f.id, f.file, f.bytes FROM attempt_figures af JOIN figures f ON f.id=af.figure_id
  WHERE af.attempt_id=? AND NOT EXISTS (SELECT 1 FROM deleted_attempts d WHERE d.id=af.attempt_id)`).get(attemptId) as Linked | undefined;

// The serve path found a linked, active crop unusable (absent or hash mismatch).
export const markBrokenFor = (db: Db, dataDir: string, attemptId: string): void => {
  const f = linked(db, attemptId);
  if (f) markBroken(db, dataDir, f.id);
};

const missingView = (db: Db, id: string): Row['figure'] => {
  const at = db.prepare('SELECT scope, n FROM attempt_figures WHERE attempt_id=?').get(id) as { scope: string; n: number } | undefined;
  return { available: false, missing: true, ...(at ? { occurrence: { scope: at.scope, occ: at.n } } : {}) };
};

// History rows after the cheap check: an available row whose file is gone or short is marked broken and reported missing.
export const healRows = <T extends Row>(db: Db, dataDir: string, rows: readonly T[]): T[] =>
  rows.map((row) => {
    if (!row.figure?.available) return row;
    const f = linked(db, row.id); // none: an earlier row sharing the same crop already marked it broken
    if (f && intact(dataDir, f)) return row;
    if (f) markBroken(db, dataDir, f.id);
    return { ...row, figure: missingView(db, row.id) };
  });
