// Automatic photo linking (P5/P6): fills only active homework rows that have no attempt_photos line.
import type { Db } from '../store/db';
import { copyFromTrace, listTracePhotos, validPhotoName } from './store';

const WORKSHEET_ID = /^[a-f0-9]{16}$/;
const SESSION_ID = /^reading-(.+)-\d+$/;

type Candidate = { id: string; worksheet_id: string | null };
type Stmt = ReturnType<Db['prepare']>;
type Index = { traceSet: Set<string>; byPrefix: Map<string, string> };
type Warn = (fields: object, msg: string) => void;

const unlinkedHomework = (db: Db): Candidate[] => db.prepare(`
  SELECT a.id, a.worksheet_id
  FROM attempts a
  WHERE a.source = 'homework'
    AND NOT EXISTS (SELECT 1 FROM deleted_attempts d WHERE d.id = a.id)
    AND NOT EXISTS (SELECT 1 FROM attempt_photos p WHERE p.attempt_id = a.id)
  ORDER BY a.ts DESC, a.id DESC
`).all() as Candidate[];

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

// Lists <dataDir>/trace once per call and never updates an existing sheet, parent or none row (P4).
export const linkPhotos = (db: Db, dataDir: string): number => {
  const candidates = unlinkedHomework(db);
  if (!candidates.length) return 0;
  const files = listTracePhotos(dataDir);
  if (!files.length) return 0;
  const { traceSet, byPrefix } = indexTrace(files);
  const sessionsStmt = db.prepare('SELECT id FROM reading_sessions WHERE attempt_id = ? ORDER BY rowid DESC');
  const readStmt = db.prepare("SELECT meta FROM usage WHERE purpose = 'read' AND ref = ? ORDER BY id DESC LIMIT 1");
  const insertStmt = db.prepare("INSERT OR IGNORE INTO attempt_photos (attempt_id, file, origin) VALUES (?, ?, 'sheet')");
  return candidates.reduce((count, row) => {
    const source = sheetSource(row.worksheet_id, byPrefix) ?? readingSource(sessionsStmt, readStmt, traceSet, row.id);
    const copied = source ? copyFromTrace(dataDir, source) : null;
    return copied ? count + Number(insertStmt.run(row.id, copied).changes) : count;
  }, 0);
};

// Safe wrapper (P5): a link failure is logged and never breaks a save or server start.
export const tryLinkPhotos = (db: Db, dataDir: string, warn: Warn = defaultWarn): number => {
  try {
    return linkPhotos(db, dataDir);
  } catch (e) {
    warn({ err: (e as Error).message }, 'link photos failed');
    return 0;
  }
};
