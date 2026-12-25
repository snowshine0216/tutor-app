// Automatic photo linking (P4-P6): fills only visible homework rows without an attempt_photos line.
import { OFF, type FigureFeature } from '../figures/feature';
import { sameQuestion } from '../memory/question';
import type { Db } from '../store/db';
import { visibleIdsOf } from './cleanup';
import { copyFromTrace, listTracePhotos, photoExists, validPhotoName } from './store';

const WORKSHEET_ID = /^[a-f0-9]{16}$/;
const SESSION_ID = /^reading-(.+)-\d+$/;

type Candidate = { id: string; ts: number; worksheet_id: string | null; orig_question: string };
type Carried = { file: string; origin: 'parent' | 'none' };
type SheetRow = { id: string; ts: number; orig_question: string; file: string | null; origin: string | null };
type Match = { hit: true; carried: Carried | null } | { hit: false };
type Stmt = ReturnType<Db['prepare']>;
type Index = { traceSet: Set<string>; byPrefix: Map<string, string> };
type Warn = (fields: object, msg: string) => void;
type SheetCheck = { ts: number; rows: SheetRow[] };
type LinkCtx = {
  dataDir: string; index: Index; sheets: ReadonlyMap<string, SheetCheck[]>; visible: ReadonlySet<string>;
  sessionsStmt: Stmt; readStmt: Stmt; insertStmt: Stmt; warn: Warn;
};

const UNLINKED_SQL = `
  SELECT a.id, a.ts, a.worksheet_id, COALESCE(o.question, a.question) AS orig_question
  FROM attempts a
  LEFT JOIN attempt_originals o ON o.id = a.id
  WHERE a.source = 'homework'
    AND NOT EXISTS (SELECT 1 FROM deleted_attempts d WHERE d.id = a.id)
    AND NOT EXISTS (SELECT 1 FROM attempt_photos p WHERE p.attempt_id = a.id)
  ORDER BY a.ts DESC, a.id DESC`;

const SHEET_ROWS_SQL = `
  SELECT a.id, a.ts, COALESCE(o.question, a.question) AS orig_question, p.file, p.origin
  FROM attempts a
  LEFT JOIN attempt_originals o ON o.id = a.id
  LEFT JOIN attempt_photos p ON p.attempt_id = a.id
  WHERE a.source = 'homework' AND a.worksheet_id = ?
    AND NOT EXISTS (SELECT 1 FROM deleted_attempts d WHERE d.id = a.id)
  ORDER BY a.ts DESC, a.id DESC`;

const unlinkedHomework = (db: Db): Candidate[] => db.prepare(UNLINKED_SQL).all() as Candidate[];

const groupChecksDesc = (rows: readonly SheetRow[]): SheetCheck[] =>
  [...Map.groupBy(rows, (r) => r.ts).entries()].sort((a, b) => b[0] - a[0]).map(([ts, xs]) => ({ ts, rows: xs }));

const toCarried = (dataDir: string, prev: SheetRow): Carried | null => {
  if (prev.origin === 'none') return { file: '', origin: 'none' };
  const file = prev.file ?? '';
  return prev.origin === 'parent' && photoExists(dataDir, file) ? { file, origin: 'parent' } : null;
};

// D: if another visible row of the new check fits the same old row (exact or reworded), carry over nothing.
const siblingClaims = (siblings: readonly SheetRow[], hit: SheetRow): boolean =>
  siblings.some((s) => s.orig_question === hit.orig_question || sameQuestion(hit.orig_question, s.orig_question));

// Of near-duplicates in one check only one was ever shown and has a line; the hidden ones say nothing about the parent's choice.
const fitting = (row: Candidate, check: readonly SheetRow[]): readonly SheetRow[] => {
  const fits = check.filter((p) => p.orig_question === row.orig_question || sameQuestion(p.orig_question, row.orig_question));
  const shown = fits.filter((p) => p.origin !== null);
  return shown.length ? shown : fits;
};

const matchInCheck = (dataDir: string, row: Candidate, check: readonly SheetRow[], siblings: readonly SheetRow[]): Match => {
  const fuzzy = fitting(row, check);
  const exact = fuzzy.find((p) => p.orig_question === row.orig_question);
  if (exact) return { hit: true, carried: toCarried(dataDir, exact) };
  if (fuzzy.length !== 1) return { hit: false };
  return { hit: true, carried: siblingClaims(siblings, fuzzy[0]) ? null : toCarried(dataDir, fuzzy[0]) };
};

// B/D: walk earlier checks newest to oldest; exact then unique sameQuestion; the first matching check decides.
const carryOver = (ctx: LinkCtx, row: Candidate): Carried | null => {
  if (!row.worksheet_id || !WORKSHEET_ID.test(row.worksheet_id)) return null;
  const checks = ctx.sheets.get(row.worksheet_id) ?? [];
  const earlier = checks.filter((c) => c.ts < row.ts);
  if (!earlier.length) return null;
  const siblings = (checks.find((c) => c.ts === row.ts)?.rows ?? []).filter((r) => r.id !== row.id && ctx.visible.has(r.id));
  const decided = earlier.reduce<Match>((found, c) => (found.hit ? found : matchInCheck(ctx.dataDir, row, c.rows, siblings)), { hit: false });
  return decided.hit ? decided.carried : null;
};

const indexTrace = (files: readonly string[]): Index => ({
  traceSet: new Set(files),
  byPrefix: new Map(files.map((name) => [name.slice(0, 16), name])),
});

const loadSheets = (db: Db, candidates: readonly Candidate[]): ReadonlyMap<string, SheetCheck[]> => {
  const wsIds = [...new Set(candidates.map((c) => c.worksheet_id).filter((w): w is string => Boolean(w && WORKSHEET_ID.test(w))))];
  if (!wsIds.length) return new Map();
  const stmt = db.prepare(SHEET_ROWS_SQL);
  return new Map(wsIds.map((ws) => [ws, groupChecksDesc(stmt.all(ws) as SheetRow[])]));
};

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
  const sessions = (sessionsStmt.all(attemptId) as { id: string }[]).map((s) => s.id);
  // Rows of 0.6.7 to 0.6.11 have no session line; their own ID names the lesson.
  return [...sessions, attemptId].map((id) => lessonImage(readStmt, traceSet, id)).find((n): n is string => n !== null) ?? null;
};

const defaultWarn: Warn = (fields, msg) => console.warn(msg, fields);

const prepareContext = (db: Db, dataDir: string, candidates: readonly Candidate[], visible: ReadonlySet<string>, warn: Warn): LinkCtx => ({
  dataDir,
  index: indexTrace(listTracePhotos(dataDir)),
  sheets: loadSheets(db, candidates),
  visible,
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

// Lists <dataDir>/trace once per call, fills only visible rows (latestHomework), and isolates copy failures.
export const linkPhotos = (db: Db, dataDir: string, warn: Warn = defaultWarn, feature: FigureFeature = OFF): number => {
  const unlinked = unlinkedHomework(db);
  if (!unlinked.length) return 0;
  const visible = visibleIdsOf(db, feature);
  const candidates = unlinked.filter((row) => visible.has(row.id));
  if (!candidates.length) return 0;
  const ctx = prepareContext(db, dataDir, candidates, visible, warn);
  return candidates.reduce((count, row) => count + linkOne(row, ctx), 0);
};

// Safe wrapper (P5): a link failure is logged and never breaks a save or server start.
export const tryLinkPhotos = (db: Db, dataDir: string, warn: Warn = defaultWarn, feature: FigureFeature = OFF): number => {
  try {
    return linkPhotos(db, dataDir, warn, feature);
  } catch (e) {
    warn({ err: (e as Error).message }, 'link photos failed');
    return 0;
  }
};
