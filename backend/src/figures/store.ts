// Staged and linked figure crops: rows (migration 9) plus files under <dataDir>/figures/. The folder is git-ignored and
// separate from <dataDir>/trace/, so clearing traces never touches a parent-visible crop. DB writes here are meant to run
// inside the caller's transaction; files are removed by the caller after COMMIT (removeFiles).
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from '../store/db';
import { expiresAt, isExpired } from './expiry';
import { inspectImage, type FigureMime, type ImageCode } from './image';
import { clearPending, markPending, reconcilePending } from './pending';

type FigureErrorCode =ImageCode | 'figure_mime_mismatch' | 'figure_unknown' | 'figure_expired' | 'figure_scope_mismatch' | 'figure_occurrence_unknown' | 'figure_occurrence_mismatch';
const STATUS: Record<FigureErrorCode, number> = {
  figure_corrupt: 400, figure_too_large: 413, figure_dimensions: 400, figure_type_unsupported: 415, figure_mime_mismatch: 400,
  figure_unknown: 404, figure_expired: 410, figure_scope_mismatch: 409, figure_occurrence_unknown: 404, figure_occurrence_mismatch: 409,
};
export class FigureError extends Error {
  readonly status: number;
  constructor(readonly code: FigureErrorCode) { super(code); this.status = STATUS[code]; }
}

// An occurrence is the server-issued id of one item within a worksheet or lesson (figure_occurrences, T107 review #3).
// The column `n` of figures and attempt_figures holds that id; the printed number and part are display data that live
// only in figure_occurrences, so `part` is kept '' here and never identifies anything.
type Occurrence = { scope: string; occ: number };
type FigureRow = { id: string; scope: string; n: number; part: string; hash: string; mime: FigureMime; bytes: number; width: number; height: number; file: string; created: number };
export type Binding = { ref: string; occ: number } | { missing: true; occ: number };
// null = a known visual question saved without its figure; pending: no crop yet, so the upload still to come links it
export type Resolved = Occurrence & { figure: FigureRow | null; pending?: true };

const dirOf = (dataDir: string) => join(dataDir, 'figures');
const FILE = /^fig_[0-9a-f-]{36}\.(png|jpg)$/;
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const rowById = (db: Db, id: string) => db.prepare('SELECT * FROM figures WHERE id=?').get(id) as FigureRow | undefined;
const isLinked = (db: Db, id: string) => db.prepare('SELECT 1 AS x FROM attempt_figures WHERE figure_id=?').get(id) !== undefined;

export const removeFiles = (dataDir: string, files: readonly string[]): void =>
  files.filter((f) => FILE.test(f)).forEach((f) => rmSync(join(dirOf(dataDir), f), { force: true }));

// Rows with no linked attempt are dropped; the files to delete after COMMIT are returned.
export const pruneFigures = (db: Db, ids: readonly string[]): string[] =>
  [...new Set(ids)].map((id) => rowById(db, id)).filter((row): row is FigureRow => row !== undefined && !isLinked(db, row.id))
    .map((row) => { db.prepare('DELETE FROM figures WHERE id=?').run(row.id); return row.file; });

export const purgeExpired = (db: Db, dataDir: string, now: Date): number => {
  const staged = db.prepare('SELECT id, created FROM figures WHERE id NOT IN (SELECT figure_id FROM attempt_figures WHERE figure_id IS NOT NULL)').all() as { id: string; created: number }[];
  const files = pruneFigures(db, staged.filter((s) => isExpired(s.created, now.getTime())).map((s) => s.id));
  removeFiles(dataDir, files);
  return files.length;
};

type Staged =FigureRow & { expiresAt: number };
type StageInput = Occurrence & { bytes: Buffer; mime: string };

const rowFor = (input: StageInput, info: { mime: FigureMime; width: number; height: number }, now: Date): FigureRow => {
  const id = `fig_${randomUUID()}`;
  return {
    id, scope: input.scope, n: input.occ, part: '', hash: sha256(input.bytes), mime: info.mime, bytes: input.bytes.length,
    width: info.width, height: info.height, file: `${id}.${info.mime === 'image/png' ? 'png' : 'jpg'}`, created: now.getTime(),
  };
};

export const stageFigure = (db: Db, dataDir: string, input: StageInput, now: Date): Staged => {
  const info = inspectImage(input.bytes);
  if (!info.ok) throw new FigureError(info.code);
  if (info.mime !== input.mime) throw new FigureError('figure_mime_mismatch');
  purgeExpired(db, dataDir, now);
  const row = rowFor(input, info, now);
  mkdirSync(dirOf(dataDir), { recursive: true });
  writeFileSync(join(dirOf(dataDir), row.file), input.bytes);
  db.exec('BEGIN IMMEDIATE'); // the crop and the attempts waiting for it (reconcilePending) commit together or not at all
  try {
    db.prepare('INSERT INTO figures (id,scope,n,part,hash,mime,bytes,width,height,file,created) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(row.id, row.scope, row.n, row.part, row.hash, row.mime, row.bytes, row.width, row.height, row.file, row.created);
    reconcilePending(db, row);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); removeFiles(dataDir, [row.file]); throw e; }
  return { ...row, expiresAt: expiresAt(row.created) };
};

// Validate ownership and scope; nothing is written. An already linked crop stays valid (a retry of the same save).
export const resolveBinding = (db: Db, scope: string, b: Binding, now: Date): Resolved => {
  if ('missing' in b) return { scope, occ: b.occ, figure: null };
  const row = rowById(db, b.ref);
  if (!row) throw new FigureError('figure_unknown');
  if (row.scope !== scope || row.n !== b.occ) throw new FigureError('figure_scope_mismatch');
  if (!isLinked(db, row.id) && isExpired(row.created, now.getTime())) throw new FigureError('figure_expired');
  return { scope, occ: b.occ, figure: row };
};

// Voice and reading saves carry no ref: use the newest live crop staged for exactly this scope and occurrence, and only one
// staged since the occurrence was last recorded: a crop of an earlier reading of the same sheet is never chosen (review #7).
export const latestStaged = (db: Db, occ: Occurrence, now: Date): Resolved | undefined => {
  const row = db.prepare(`SELECT * FROM figures WHERE scope=? AND n=?
    AND created >= COALESCE((SELECT MAX(recorded) FROM figure_occurrence_meta WHERE scope=? AND occ=?), 0)
    ORDER BY created DESC, rowid DESC LIMIT 1`).get(occ.scope, occ.occ, occ.scope, occ.occ) as FigureRow | undefined;
  return row && (isLinked(db, row.id) || !isExpired(row.created, now.getTime())) ? { ...occ, figure: row } : undefined;
};

// Commit the link in the attempt's transaction. Returns the replaced figure id, if any, for pruning.
export const linkAttempt = (db: Db, attemptId: string, r: Resolved, source?: string): string | undefined => {
  const prev = (db.prepare('SELECT figure_id FROM attempt_figures WHERE attempt_id=?').get(attemptId) as { figure_id: string | null } | undefined)?.figure_id;
  db.prepare(`INSERT INTO attempt_figures (attempt_id,figure_id,scope,n,part,hash,missing) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(attempt_id) DO UPDATE SET figure_id=excluded.figure_id, scope=excluded.scope, n=excluded.n, part=excluded.part, hash=excluded.hash, missing=excluded.missing`)
    .run(attemptId, r.figure?.id ?? null, r.scope, r.occ, '', r.figure?.hash ?? '', r.figure ? 0 : 1);
  if (r.pending) markPending(db, attemptId, r.scope, r.occ); else clearPending(db, attemptId);
  if (source) db.prepare('INSERT OR REPLACE INTO attempt_figure_sources (attempt_id, source) VALUES (?,?)').run(attemptId, source);
  return prev && prev !== r.figure?.id ? prev : undefined;
};

// Soft deletion: the crop is revoked (identity kept so the row still masks older duplicates) and the file is pruned.
// A retry of the same item shares one crop between its saves; those hidden older saves lose it with the visible one.
export const revokeAndPrune = (db: Db, attemptIds: readonly string[]): string[] => {
  const linked = db.prepare('SELECT figure_id FROM attempt_figures WHERE attempt_id=? AND figure_id IS NOT NULL');
  const ids = attemptIds.map((id) => (linked.get(id) as { figure_id: string } | undefined)?.figure_id).filter((x): x is string => Boolean(x));
  ids.forEach((id) => db.prepare('UPDATE attempt_figures SET figure_id=NULL WHERE figure_id=?').run(id));
  return pruneFigures(db, ids);
};

// Only an active (not deleted), linked crop whose bytes still match their hash is served.
export const readFigure = (db: Db, dataDir: string, attemptId: string): { mime: FigureMime; bytes: Buffer } | null => {
  const row = db.prepare(`SELECT f.* FROM attempt_figures af JOIN figures f ON f.id=af.figure_id
    WHERE af.attempt_id=? AND NOT EXISTS (SELECT 1 FROM deleted_attempts d WHERE d.id=af.attempt_id)`).get(attemptId) as FigureRow | undefined;
  const file = row && FILE.test(row.file) ? join(dirOf(dataDir), row.file) : undefined;
  if (!row || !file || !existsSync(file)) return null;
  const bytes = readFileSync(file);
  return sha256(bytes) === row.hash ? { mime: row.mime, bytes } : null;
};

// The item occurrence an existing attempt is known to be: its binding (even a missing one), or the lesson and question
// of its reading session. An unbound homework attempt has none, so a crop can never be attached to it by guesswork.
export const occurrenceOfAttempt = (db: Db, attemptId: string): Occurrence | undefined => {
  const bound = db.prepare('SELECT scope, n FROM attempt_figures WHERE attempt_id=?').get(attemptId) as { scope: string; n: number } | undefined;
  if (bound) return { scope: bound.scope, occ: bound.n };
  const session = db.prepare('SELECT id FROM reading_sessions WHERE attempt_id=?').get(attemptId) as { id: string } | undefined;
  const m = /^reading-(.+)-(\d+)$/.exec(session?.id ?? '');
  return m ? { scope: m[1], occ: Number(m[2]) } : undefined; // a reading question's position is its occurrence id (D71)
};
