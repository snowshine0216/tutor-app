// SQLite persistence for the single-row trace_export state and reading usage batches.
import { randomBytes } from 'node:crypto';
import type { Db } from '../store/db';
import { clearTraceText } from '../trace/repo';
import type { StoredUsageRow } from './span';

type TraceExportState = { dbId: string; lastId: number; skipped: number; clearAt: number | null };
export type TraceStatus = { enabled: boolean; waiting: number; skipped: number; clearing: boolean; lastError: string | null };
type RawState = { db_id: string; last_id: number; skipped: number; clear_at: number | null };
type RawUsage = Record<string, unknown>;

const toState = (r: RawState | undefined): TraceExportState | null =>
  r ? { dbId: r.db_id, lastId: r.last_id, skipped: r.skipped, clearAt: r.clear_at ?? null } : null;

const maxUsageId = (db: Db): number =>
  Number((db.prepare('SELECT COALESCE(MAX(id), 0) AS m FROM usage').get() as { m: number }).m);

export const getTraceExport = (db: Db): TraceExportState | null =>
  toState(db.prepare('SELECT db_id, last_id, skipped, clear_at FROM trace_export WHERE id = 1').get() as RawState | undefined);

const hasTraceExport = (db: Db): boolean => getTraceExport(db) !== null;

export const initTraceExport = (db: Db): TraceExportState => {
  const existing = getTraceExport(db);
  if (existing) return existing;
  const dbId = randomBytes(16).toString('hex');
  db.prepare('INSERT OR IGNORE INTO trace_export (id, db_id, last_id, skipped, clear_at) VALUES (1, ?, ?, 0, NULL)')
    .run(dbId, maxUsageId(db));
  return getTraceExport(db)!;
};

const countWaiting = (db: Db, lastId: number): number =>
  Number((db.prepare('SELECT COUNT(*) AS n FROM usage WHERE id > ?').get(lastId) as { n: number }).n);

export const advanceLastId = (db: Db, id: number): void => {
  db.prepare('UPDATE trace_export SET last_id = MAX(last_id, ?) WHERE id = 1').run(id);
};

export const recordSkipped = (db: Db, count: number): void => {
  if (count > 0) db.prepare('UPDATE trace_export SET skipped = skipped + ? WHERE id = 1').run(count);
};

const markClearPending = (db: Db, clearAt: number): void => {
  db.prepare(
    `UPDATE trace_export
     SET clear_at = CASE WHEN clear_at IS NULL OR ? > clear_at THEN ? ELSE clear_at END,
         last_id = MAX(last_id, ?) WHERE id = 1`,
  ).run(clearAt, clearAt, maxUsageId(db));
};

export const completeClear = (db: Db, expectedClearAt: number): void => {
  db.prepare('UPDATE trace_export SET clear_at = NULL WHERE id = 1 AND clear_at = ?').run(expectedClearAt);
};

export const clearTraceAndMark = (db: Db, nowMs: number): number => {
  db.exec('BEGIN IMMEDIATE');
  try {
    const calls = clearTraceText(db);
    if (hasTraceExport(db)) markClearPending(db, nowMs);
    db.exec('COMMIT');
    return calls;
  } catch (e) { db.exec('ROLLBACK'); throw e; }
};

export const readTraceStatus = (db: Db, enabled: boolean, lastError: string | null): TraceStatus => {
  const s = getTraceExport(db);
  if (!s) return { enabled, waiting: 0, skipped: 0, clearing: false, lastError };
  return { enabled, waiting: countWaiting(db, s.lastId), skipped: s.skipped, clearing: s.clearAt !== null, lastError };
};

const parseMeta = (raw: unknown): Record<string, unknown> => {
  if (typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch { return {}; }
};

const usageTokens = (r: RawUsage) => ({
  inputTokens: Number(r.input_tokens ?? 0), cachedInputTokens: Number(r.cached_input_tokens ?? 0),
  outputTokens: Number(r.output_tokens ?? 0), reasoningTokens: Number(r.reasoning_tokens ?? 0),
  inputAudioTokens: Number(r.input_audio_tokens ?? 0), cachedAudioTokens: Number(r.cached_audio_tokens ?? 0),
  outputAudioTokens: Number(r.output_audio_tokens ?? 0),
});

const toStoredUsage = (r: RawUsage): StoredUsageRow => ({
  id: Number(r.id), ts: Number(r.ts), kind: r.kind as StoredUsageRow['kind'],
  provider: String(r.provider), model: String(r.model), effort: (r.effort as string | null) ?? null,
  purpose: String(r.purpose), ...usageTokens(r), cost: Number(r.cost ?? 0), currency: String(r.currency),
  latencyMs: r.latency_ms == null ? null : Number(r.latency_ms), ok: r.ok === 1,
  error: (r.error as string | null) ?? null, ref: (r.ref as string | null) ?? null,
  code: (r.code as string | null) ?? null, meta: parseMeta(r.meta),
});

export const readUsageBatch = (db: Db, afterId: number, limit: number): StoredUsageRow[] =>
  (db.prepare('SELECT * FROM usage WHERE id > ? ORDER BY id ASC LIMIT ?').all(afterId, limit) as RawUsage[])
    .map(toStoredUsage);
