// Server-established occurrences (T107 review #3/#6). When a photo is graded or read, the server records what it found:
// per scope (worksheet id or lesson id) one row per item, naming the occurrence id the item was stamped with, its printed
// number and part (display only) and its normalised question text. A crop may only be staged for a recorded occurrence,
// and an attempt may only carry a crop for the occurrence its own question text belongs to.
import type { OccurrenceRow } from '@tutor/shared';
import type { Db } from '../store/db';
import { FigureError } from './store';

export const qkeyOf = (text: string): string => text.normalize('NFKC').replace(/\s+/g, '').toLowerCase();

type KnownOccurrence = { occ: number; n: number; part: string; keys: string[] };

// Replaces the scope's record: reading the same photo again re-issues the same ids for the same items.
// `recorded` dates the generation: a crop staged before it belongs to an earlier reading and is never chosen for a save.
export const recordOccurrences = (db: Db, scope: string, rows: readonly OccurrenceRow[], now = new Date()): void => {
  const put = db.prepare('INSERT INTO figure_occurrences (scope, occ, seq, n, part, qkey) VALUES (?,?,?,?,?,?)');
  const meta = db.prepare('INSERT OR REPLACE INTO figure_occurrence_meta (scope, occ, visual, recorded) VALUES (?,?,?,?)');
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM figure_occurrences WHERE scope=?').run(scope);
    db.prepare('DELETE FROM figure_occurrence_meta WHERE scope=?').run(scope);
    rows.forEach((r, seq) => put.run(scope, r.occ, seq, r.n, r.part, qkeyOf(r.question)));
    [...new Set(rows.map((r) => r.occ))].forEach((occ) => meta.run(scope, occ, rows.some((r) => r.occ === occ && r.visual) ? 1 : 0, now.getTime()));
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
};

const knownOccurrence = (db: Db, scope: string, occ: number): KnownOccurrence | undefined => {
  const rows = db.prepare('SELECT n, part, qkey FROM figure_occurrences WHERE scope=? AND occ=? ORDER BY seq').all(scope, occ) as { n: number; part: string; qkey: string }[];
  return rows[0] ? { occ, n: rows[0].n, part: rows[0].part, keys: rows.map((r) => r.qkey) } : undefined;
};

// Staging, saving and replacing all start here: an occurrence the server never recorded for this scope does not exist.
export const requireOccurrence = (db: Db, scope: string, occ: number): KnownOccurrence => {
  const known = knownOccurrence(db, scope, occ);
  if (!known) throw new FigureError('figure_occurrence_unknown');
  return known;
};

// The attempt's own question must be one of the texts the server read for this occurrence (its steps share one).
export const requireQuestion = (known: KnownOccurrence, question: string): void => {
  if (!known.keys.includes(qkeyOf(question))) throw new FigureError('figure_occurrence_mismatch');
};

// The server's own record of whether the occurrence is a diagram or an unplaced figure (never taken from a browser payload).
export const isVisualOccurrence = (db: Db, scope: string, occ: number): boolean =>
  db.prepare('SELECT 1 AS x FROM figure_occurrence_meta WHERE scope=? AND occ=? AND visual=1').get(scope, occ) !== undefined;
