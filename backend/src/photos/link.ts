// Automatic photo linking (P4-P6): fills missing picture lines and records reading sources for visible rows.
import { OFF, type FigureFeature } from '../figures/feature';
import type { Db } from '../store/db';
import { carryOver, loadChecks, type Candidate, type PhotoChecks } from './carry';
import { visibleIdsOf } from './cleanup';
import { copyFromTrace, listTracePhotos, validPhotoName } from './store';

const WORKSHEET_ID = /^[a-f0-9]{16}$/;
const SESSION_ID = /^reading-(.+)-\d+$/;

type Stmt = ReturnType<Db['prepare']>;
type LinkCandidate = Candidate & { has_line: number };
type Index = { traceSet: Set<string>; byPrefix: Map<string, string> };
type Warn = (fields: object, msg: string) => void;
type LinkCtx = {
  dataDir: string; index: Index; photos: ReadonlyMap<string, readonly string[]>; checks: PhotoChecks; visible: ReadonlySet<string>;
  sourceStmt: Stmt; dropStmt: Stmt; insertStmt: Stmt; warn: Warn;
};

const CANDIDATES_SQL = `
  SELECT a.id, COALESCE(ac.ts, a.ts) AS ts, a.worksheet_id, COALESCE(o.question, a.question) AS orig_question,
         p.attempt_id IS NOT NULL AS has_line
  FROM attempts a
  LEFT JOIN attempt_checks ac ON ac.attempt_id = a.id
  LEFT JOIN attempt_originals o ON o.id = a.id
  LEFT JOIN attempt_photos p ON p.attempt_id = a.id
  WHERE NOT EXISTS (SELECT 1 FROM deleted_attempts d WHERE d.id = a.id)
    AND ((p.attempt_id IS NULL AND a.source = 'homework') OR (
      (p.attempt_id IS NULL OR (a.source = 'practice' AND a.worksheet_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM attempt_sources s WHERE s.attempt_id = a.id)))
      AND EXISTS (SELECT 1 FROM reading_sessions r WHERE r.attempt_id = a.id)
    ))
  ORDER BY COALESCE(ac.ts, a.ts) DESC, a.id DESC`;

const indexTrace = (files: readonly string[]): Index => ({
  traceSet: new Set(files),
  byPrefix: new Map(files.map((name) => [name.slice(0, 16), name])),
});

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

const readingPrefixOf = (db: Db, { traceSet }: Index, order: 'ASC' | 'DESC') => {
  const sessionsStmt = db.prepare(`SELECT id FROM reading_sessions WHERE attempt_id = ? ORDER BY rowid ${order}`);
  const readStmt = db.prepare("SELECT meta FROM usage WHERE purpose = 'read' AND ref = ? ORDER BY id DESC LIMIT 1");
  return (id: string) => readingSource(sessionsStmt, readStmt, traceSet, id)?.slice(0, 16);
};

// The photos of each row (first 16 characters of the hash): worksheet_id, then the photo a 拍照读题 lesson read. A 检查 row
// that a later reading used again has both.
const photosOf = (db: Db, index: Index, candidates: readonly Candidate[]): ReadonlyMap<string, readonly string[]> => {
  const readingOf = readingPrefixOf(db, index, 'DESC');
  const sheetOf = (row: Candidate) => (row.worksheet_id && WORKSHEET_ID.test(row.worksheet_id) ? [row.worksheet_id] : []);
  const keptStmt = db.prepare('SELECT photo FROM attempt_sources WHERE attempt_id = ?');
  const keptOf = (row: Candidate) => (keptStmt.get(row.id) as { photo: string } | undefined)?.photo;
  const readOf = (row: Candidate) =>
    [readingOf(row.id) ?? keptOf(row)].filter((p) => p !== undefined);
  return new Map(candidates.map((row) => [row.id, [...sheetOf(row), ...readOf(row)]] as const));
};

const defaultWarn: Warn = (fields, msg) => console.warn(msg, fields);

const prepareContext = (db: Db, dataDir: string, index: Index, candidates: readonly Candidate[], visible: ReadonlySet<string>, warn: Warn): LinkCtx => {
  const photos = photosOf(db, index, candidates);
  return {
    dataDir, index, photos, visible, warn,
    checks: loadChecks(db, [...photos.values()].flat()),
    sourceStmt: db.prepare('INSERT OR REPLACE INTO attempt_sources (attempt_id, photo) VALUES (?, ?)'),
    dropStmt: db.prepare('DELETE FROM attempt_sources WHERE attempt_id = ?'),
    insertStmt: db.prepare('INSERT OR IGNORE INTO attempt_photos (attempt_id, file, origin) VALUES (?, ?, ?)'),
  };
};

const carriedHit = (row: Candidate, photos: readonly string[], ctx: LinkCtx) =>
  photos.map((photo) => ({ photo, carried: carryOver(ctx.dataDir, row, ctx.checks.get(photo) ?? [], ctx.visible) }))
    .find((hit) => hit.carried != null) ?? null;

const pageHit = (photos: readonly string[], ctx: LinkCtx) => {
  const photo = photos.find((p) => ctx.index.byPrefix.has(p));
  const name = photo ? ctx.index.byPrefix.get(photo) : undefined;
  const file = name ? copyFromTrace(ctx.dataDir, name) : null;
  return photo && file ? { photo, file, origin: 'sheet' as const } : null;
};

const decidingHit = (row: Candidate, photos: readonly string[], ctx: LinkCtx) => {
  const carried = carriedHit(row, photos, ctx);
  return carried?.carried ? { photo: carried.photo, file: carried.carried.file, origin: carried.carried.origin } : pageHit(photos, ctx);
};

const linkOne = (row: Candidate, ctx: LinkCtx): number => {
  try {
    const photos = ctx.photos.get(row.id) ?? [];
    // Kept apart from the call records, so a later reading finds this row after 清除调用记录.
    photos.filter((p) => p !== row.worksheet_id).forEach((p) => ctx.sourceStmt.run(row.id, p));
    const hit = decidingHit(row, photos, ctx);
    // The row does not belong to the other photo.
    if (hit?.photo === row.worksheet_id) ctx.dropStmt.run(row.id);
    return hit ? Number(ctx.insertStmt.run(row.id, hit.file, hit.origin).changes) : 0;
  } catch (e) {
    ctx.warn({ attemptId: row.id, err: (e as Error).message }, 'link photo failed');
    return 0;
  }
};

// A row with a picture keeps its first reading source so later readings can find its choice.
const recordMissingSources = (db: Db, index: Index, rows: readonly Candidate[], warn: Warn): void => {
  if (!rows.length) return;
  const readingOf = readingPrefixOf(db, index, 'ASC');
  const insert = db.prepare('INSERT OR IGNORE INTO attempt_sources (attempt_id, photo) VALUES (?, ?)');
  rows.forEach(({ id }) => {
    try {
      const photo = readingOf(id);
      if (photo) insert.run(id, photo);
    } catch (e) {
      warn({ attemptId: id, err: (e as Error).message }, 'link photo failed');
    }
  });
};

// Lists <dataDir>/trace once per call, fills only visible rows (latestHomework), and isolates copy failures.
export const linkPhotos = (db: Db, dataDir: string, warn: Warn = defaultWarn, feature: FigureFeature = OFF): number => {
  const needed = db.prepare(CANDIDATES_SQL).all() as LinkCandidate[];
  if (!needed.length) return 0;
  const visible = visibleIdsOf(db, feature);
  const candidates = needed.filter((row) => visible.has(row.id));
  if (!candidates.length) return 0;
  const index = indexTrace(listTracePhotos(dataDir));
  recordMissingSources(db, index, candidates.filter((row) => row.has_line), warn);
  const unlinked = candidates.filter((row) => !row.has_line);
  if (!unlinked.length) return 0;
  const ctx = prepareContext(db, dataDir, index, unlinked, visible, warn);
  return unlinked.reduce((count, row) => count + linkOne(row, ctx), 0);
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
