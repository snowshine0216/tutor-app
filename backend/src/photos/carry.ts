// Carrying the parent's picture choice (upload or removal) to a new row of the same photo and question (P4).
import { sameQuestion } from '../memory/question';
import type { Db } from '../store/db';
import { photoExists } from './store';

export type Candidate = { id: string; ts: number; worksheet_id: string | null; orig_question: string };
type Carried = { file: string; origin: 'parent' | 'none' };
type PhotoRow = { id: string; ts: number; orig_question: string; file: string | null; origin: string | null };
type Match = { hit: true; carried: Carried | null } | { hit: false };
type Check = { ts: number; rows: PhotoRow[] };
/** Rows of each photo (first 16 characters of its hash), newest first and grouped by save. */
export type PhotoChecks = ReadonlyMap<string, readonly Check[]>;

// 检查 rows name their photo in worksheet_id, 拍照读题 rows in attempt_sources.
const PHOTO_ROWS_SQL = `
  SELECT a.id, COALESCE(ac.ts, a.ts) AS ts, COALESCE(o.question, a.question) AS orig_question, p.file, p.origin
  FROM attempts a
  LEFT JOIN attempt_checks ac ON ac.attempt_id = a.id
  LEFT JOIN attempt_originals o ON o.id = a.id
  LEFT JOIN attempt_photos p ON p.attempt_id = a.id
  WHERE (a.worksheet_id = ? OR a.id IN (SELECT attempt_id FROM attempt_sources WHERE photo = ?))
    AND NOT EXISTS (SELECT 1 FROM deleted_attempts d WHERE d.id = a.id)
  ORDER BY COALESCE(ac.ts, a.ts) DESC, a.id DESC`;

const groupChecksDesc = (rows: readonly PhotoRow[]): Check[] =>
  [...Map.groupBy(rows, (r) => r.ts).entries()].sort((a, b) => b[0] - a[0]).map(([ts, xs]) => ({ ts, rows: xs }));

export const loadChecks = (db: Db, photos: readonly string[]): PhotoChecks => {
  const stmt = db.prepare(PHOTO_ROWS_SQL);
  return new Map([...new Set(photos)].map((photo) => [photo, groupChecksDesc(stmt.all(photo, photo) as PhotoRow[])]));
};

const toCarried = (dataDir: string, prev: PhotoRow): Carried | null => {
  if (prev.origin === 'none') return { file: '', origin: 'none' };
  const file = prev.file ?? '';
  return prev.origin === 'parent' && photoExists(dataDir, file) ? { file, origin: 'parent' } : null;
};

// An exact match wins. Otherwise another visible row that fits makes the choice ambiguous.
const siblingClaims = (row: Candidate, siblings: readonly PhotoRow[], hit: PhotoRow): boolean =>
  row.orig_question !== hit.orig_question
  && siblings.some((s) => s.orig_question === hit.orig_question || sameQuestion(hit.orig_question, s.orig_question));

const visibleSiblings = (row: Candidate, ownSave: readonly PhotoRow[], shown: ReadonlySet<string>): PhotoRow[] =>
  ownSave.filter((r) => r.id !== row.id && shown.has(r.id));

// Only a row with a picture line says anything about the parent's choice: a hidden near-duplicate or an unlinked row has none.
// The exact text wins, then the only reworded one; two reworded ones decide nothing.
const fitting = (row: Candidate, check: readonly PhotoRow[]): PhotoRow | undefined => {
  const told = check.filter((p) => p.origin !== null);
  const exact = told.find((p) => p.orig_question === row.orig_question);
  if (exact) return exact;
  const fuzzy = told.filter((p) => sameQuestion(p.orig_question, row.orig_question));
  return fuzzy.length === 1 ? fuzzy[0] : undefined;
};

// Rows of other saves that the page hides behind this one: same photo, same question. The app can use such a row again.
export const hiddenTwins = (db: Db, id: string, visible: () => ReadonlySet<string>): { id: string; file: string }[] => {
  const row = db.prepare(`SELECT a.id, COALESCE(ac.ts, a.ts) AS ts, a.worksheet_id, COALESCE(o.question, a.question) AS orig_question, s.photo
    FROM attempts a LEFT JOIN attempt_checks ac ON ac.attempt_id = a.id
    LEFT JOIN attempt_originals o ON o.id = a.id LEFT JOIN attempt_sources s ON s.attempt_id = a.id
    WHERE a.id = ?`).get(id) as (Candidate & { photo: string | null }) | undefined;
  if (!row) return [];
  const photos = [row.worksheet_id, row.photo].filter((p): p is string => Boolean(p));
  const checks = [...loadChecks(db, photos).values()].flat();
  const twins = checks.filter((c) => c.ts !== row.ts).map((c) => fitting(row, c.rows)).filter((r) => r !== undefined);
  if (!twins.length) return [];
  const shown = visible();
  const siblings = visibleSiblings(row, checks.filter((c) => c.ts === row.ts).flatMap((c) => c.rows), shown);
  return twins.filter((r) => !shown.has(r.id) && !siblingClaims(row, siblings, r)).map((r) => ({ id: r.id, file: r.file ?? '' }));
};

const matchInCheck = (dataDir: string, row: Candidate, check: readonly PhotoRow[], siblings: readonly PhotoRow[]): Match => {
  const old = fitting(row, check);
  if (!old) return { hit: false };
  const claimed = siblingClaims(row, siblings, old);
  return { hit: true, carried: claimed ? null : toCarried(dataDir, old) };
};

// B/D: walk the other saves newest to oldest; the first one that has the question decides. A hidden row shown again is
// older than the save with the parent's newest choice, so later saves count too.
export const carryOver = (dataDir: string, row: Candidate, checks: readonly Check[], visible: ReadonlySet<string>): Carried | null => {
  const siblings = visibleSiblings(row, checks.find((c) => c.ts === row.ts)?.rows ?? [], visible);
  const decided = checks.filter((c) => c.ts !== row.ts)
    .reduce<Match>((found, c) => (found.hit ? found : matchInCheck(dataDir, row, c.rows, siblings)), { hit: false });
  return decided.hit ? decided.carried : null;
};
