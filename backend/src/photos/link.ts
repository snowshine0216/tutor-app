// Automatic photo linking (P5/P6): fills only active homework rows that have no attempt_photos line.
import { sameQuestion } from '../memory/question';
import type { Db } from '../store/db';
import { copyFromTrace, listTracePhotos, photoExists, validPhotoName } from './store';

const WORKSHEET_ID = /^[a-f0-9]{16}$/;
const SESSION_ID = /^reading-(.+)-\d+$/;

type Candidate = { id: string; ts: number; worksheet_id: string | null; orig_question: string };
type Carried = { file: string; origin: 'parent' | 'none' };
type PriorRow = { orig_question: string; file: string | null; origin: string | null };
type Stmt = ReturnType<Db['prepare']>;
type Index = { traceSet: Set<string>; byPrefix: Map<string, string> };
type Warn = (fields: object, msg: string) => void;
type LinkCtx = {
  dataDir: string; index: Index; carryStmt: Stmt; prevCheckStmt: Stmt; newCheckStmt: Stmt;
  sessionsStmt: Stmt; readStmt: Stmt; insertStmt: Stmt; warn: Warn;
};

const unlinkedHomework = (db: Db): Candidate[] => db.prepare(`
  SELECT a.id, a.ts, a.worksheet_id, COALESCE(o.question, a.question) AS orig_question
  FROM attempts a
  LEFT JOIN attempt_originals o ON o.id = a.id
  WHERE a.source = 'homework'
    AND NOT EXISTS (SELECT 1 FROM deleted_attempts d WHERE d.id = a.id)
    AND NOT EXISTS (SELECT 1 FROM attempt_photos p WHERE p.attempt_id = a.id)
  ORDER BY a.ts DESC, a.id DESC
`).all() as Candidate[];

const toCarried = (dataDir: string, prev: { file: string | null; origin: string | null }): Carried | null => {
  if (prev.origin === 'none') return { file: '', origin: 'none' };
  const file = prev.file ?? '';
  return prev.origin === 'parent' && photoExists(dataDir, file) ? { file, origin: 'parent' } : null;
};

// P4: exact original text first; else unique sameQuestion match in the newest earlier check, not claimed by another row.
const fuzzyCarry = (ctx: LinkCtx, row: Candidate, wsId: string): Carried | null => {
  const prevRows = ctx.prevCheckStmt.all(wsId, wsId, row.ts) as PriorRow[];
  const matches = prevRows.filter((p) => sameQuestion(p.orig_question, row.orig_question));
  if (matches.length !== 1) return null;
  const hit = matches[0];
  const others = new Set((ctx.newCheckStmt.all(wsId, row.ts, row.id) as { orig_question: string }[]).map((r) => r.orig_question));
  return others.has(hit.orig_question) ? null : toCarried(ctx.dataDir, hit);
};

const carryOver = (ctx: LinkCtx, row: Candidate): Carried | null => {
  if (!row.worksheet_id || !WORKSHEET_ID.test(row.worksheet_id)) return null;
  const prev = ctx.carryStmt.get(row.worksheet_id, row.orig_question, row.id, row.ts, row.ts, row.id) as { file: string; origin: string } | undefined;
  return prev ? toCarried(ctx.dataDir, prev) : fuzzyCarry(ctx, row, row.worksheet_id);
};

const indexTrace = (files: readonly string[]): Index => ({
  traceSet: new Set(files),
  byPrefix: new Map(files.map((name) => [name.slice(0, 16), name])),
});

const sheetSource = (worksheetId: string | null, byPrefix: Map<string, string>): string | null =>
  worksheetId && WORKSHEET_ID.test(worksheetId) ? byPrefix.get(worksheetId) ?? null : null;

const parseMetaImage = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null;
  try {
    const images = (JSON.parse(raw) as { images?: unknown }).images;
    return Array.isArray(images) && typeof images[0] === 'string' ? images[0] : null;
  } catch { return null; }
};

const lessonImage = (readStmt: Stmt, traceSet: Set<string>, sessionId: string): string | null => {
  const lessonId = SESSION_ID.exec(sessionId)?.[1];
  if (!lessonId) return null;
  const row = readStmt.get(lessonId) as { meta?: unknown } | undefined;
  const name = parseMetaImage(row?.meta);
  return name && validPhotoName(name) && traceSet.has(name) ? name : null;
};

const readingSource = (sessionsStmt: Stmt, readStmt: Stmt, traceSet: Set<string>, attemptId: string): string | null => {
  const sessions = sessionsStmt.all(attemptId) as { id: string }[];
  return sessions.map((s) => lessonImage(readStmt, traceSet, s.id)).find((n): n is string => n !== null) ?? null;
};

const defaultWarn: Warn = (fields, msg) => console.warn(msg, fields);

const CARRY_SQL = `SELECT p.file, p.origin FROM attempts a JOIN attempt_photos p ON p.attempt_id = a.id LEFT JOIN attempt_originals o ON o.id = a.id
  WHERE a.source = 'homework' AND a.worksheet_id = ? AND COALESCE(o.question, a.question) = ?
    AND a.id != ? AND (a.ts < ? OR (a.ts = ? AND a.id < ?))
    AND NOT EXISTS (SELECT 1 FROM deleted_attempts d WHERE d.id = a.id)
  ORDER BY a.ts DESC, a.id DESC LIMIT 1`;

const PREV_CHECK_SQL = `SELECT COALESCE(o.question, a.question) AS orig_question, p.file, p.origin
  FROM attempts a LEFT JOIN attempt_originals o ON o.id = a.id LEFT JOIN attempt_photos p ON p.attempt_id = a.id
  WHERE a.source = 'homework' AND a.worksheet_id = ?
    AND a.ts = (SELECT MAX(a2.ts) FROM attempts a2 WHERE a2.source = 'homework' AND a2.worksheet_id = ? AND a2.ts < ?
      AND NOT EXISTS (SELECT 1 FROM deleted_attempts d2 WHERE d2.id = a2.id))
    AND NOT EXISTS (SELECT 1 FROM deleted_attempts d WHERE d.id = a.id)`;

const NEW_CHECK_SQL = `SELECT COALESCE(o.question, a.question) AS orig_question
  FROM attempts a LEFT JOIN attempt_originals o ON o.id = a.id
  WHERE a.source = 'homework' AND a.worksheet_id = ? AND a.ts = ? AND a.id != ?
    AND NOT EXISTS (SELECT 1 FROM deleted_attempts d WHERE d.id = a.id)`;

const prepareStatements = (db: Db) => ({
  carryStmt: db.prepare(CARRY_SQL),
  prevCheckStmt: db.prepare(PREV_CHECK_SQL),
  newCheckStmt: db.prepare(NEW_CHECK_SQL),
});

const prepareContext = (db: Db, dataDir: string, warn: Warn): LinkCtx => ({
  dataDir,
  index: indexTrace(listTracePhotos(dataDir)),
  ...prepareStatements(db),
  sessionsStmt: db.prepare('SELECT id FROM reading_sessions WHERE attempt_id = ? ORDER BY rowid DESC'),
  readStmt: db.prepare("SELECT meta FROM usage WHERE purpose = 'read' AND ref = ? ORDER BY id DESC LIMIT 1"),
  insertStmt: db.prepare('INSERT OR IGNORE INTO attempt_photos (attempt_id, file, origin) VALUES (?, ?, ?)'),
  warn,
});

const linkOne = (row: Candidate, ctx: LinkCtx): number => {
  try {
    const carried = carryOver(ctx, row);
    if (carried) return Number(ctx.insertStmt.run(row.id, carried.file, carried.origin).changes);
    const source = sheetSource(row.worksheet_id, ctx.index.byPrefix) ?? readingSource(ctx.sessionsStmt, ctx.readStmt, ctx.index.traceSet, row.id);
    const copied = source ? copyFromTrace(ctx.dataDir, source) : null;
    return copied ? Number(ctx.insertStmt.run(row.id, copied, 'sheet').changes) : 0;
  } catch (e) {
    ctx.warn({ attemptId: row.id, err: (e as Error).message }, 'link photo failed');
    return 0;
  }
};

// Lists <dataDir>/trace once per call, carries over P4 choices, and isolates copy failures per row (P4/P5).
export const linkPhotos = (db: Db, dataDir: string, warn: Warn = defaultWarn): number => {
  const candidates = unlinkedHomework(db);
  if (!candidates.length) return 0;
  const ctx = prepareContext(db, dataDir, warn);
  return candidates.reduce((count, row) => count + linkOne(row, ctx), 0);
};

// Safe wrapper (P5): a link failure is logged and never breaks a save or server start.
export const tryLinkPhotos = (db: Db, dataDir: string, warn: Warn = defaultWarn): number => {
  try {
    return linkPhotos(db, dataDir, warn);
  } catch (e) {
    warn({ err: (e as Error).message }, 'link photos failed');
    return 0;
  }
};
