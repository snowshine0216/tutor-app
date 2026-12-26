import { readFileSync } from 'node:fs';

type OffsiteWarning = null | 'database' | 'photos' | 'both';
type OffsiteStatusView = {
  setUp: boolean;
  database: { at: string } | null;
  photos: { at: string } | null;
  warning: OffsiteWarning;
};

type ParsedRecord = {
  since: string;
  database: { at: string } | null;
  photos: { at: string } | null;
};

const HOUR_MS = 60 * 60 * 1000;
const DB_MAX_AGE_MS = 48 * HOUR_MS;
const PHOTOS_MAX_AGE_MS = 8 * 24 * HOUR_MS;
const FUTURE_TOLERANCE_MS = HOUR_MS;
const CODES = new Set(['settings', 'source', 'pack', 'encrypt', 'upload', 'check']);
const KINDS = new Set(['database', 'photos']);

const isIso = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && Number.isFinite(Date.parse(v));

const parseEntry = (v: unknown): { at: string } | null | 'bad' => {
  if (v === null) return null;
  if (typeof v !== 'object') return 'bad';
  const entry = v as Record<string, unknown>;
  if (!isIso(entry.at) || typeof entry.bytes !== 'number' || !Number.isFinite(entry.bytes) || entry.bytes < 0) return 'bad';
  return { at: entry.at };
};

const validLastError = (v: unknown): boolean => {
  if (v === null) return true;
  if (typeof v !== 'object') return false;
  const err = v as Record<string, unknown>;
  return KINDS.has(String(err.kind)) && CODES.has(String(err.code)) && isIso(err.at);
};

const parseOffsiteRecord = (text: string): ParsedRecord | null => {
  try {
    const raw = JSON.parse(text) as Record<string, unknown>;
    if (!raw || raw.schema !== 1 || !isIso(raw.since) || !validLastError(raw.lastError)) return null;
    const database = parseEntry(raw.database);
    const photos = parseEntry(raw.photos);
    if (database === 'bad' || photos === 'bad') return null;
    return { since: raw.since, database, photos };
  } catch { return null; }
};

const isStale = (atIso: string, maxAgeMs: number, nowMs: number): boolean => {
  const diff = nowMs - Date.parse(atIso);
  if (diff < 0) return -diff > FUTURE_TOLERANCE_MS;
  return diff > maxAgeMs;
};

export const offsiteWarning = (record: ParsedRecord, nowMs: number): OffsiteWarning => {
  const dbOld = isStale(record.database?.at ?? record.since, DB_MAX_AGE_MS, nowMs);
  const phOld = isStale(record.photos?.at ?? record.since, PHOTOS_MAX_AGE_MS, nowMs);
  if (dbOld && phOld) return 'both';
  if (dbOld) return 'database';
  if (phOld) return 'photos';
  return null;
};

const isMissing = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && (error as { code: string }).code === 'ENOENT';

export const readOffsiteStatusView = (path: string | undefined, nowMs: number): OffsiteStatusView => {
  if (!path) return { setUp: false, database: null, photos: null, warning: null };
  let text: string;
  try { text = readFileSync(path, 'utf8'); }
  catch (error) {
    if (isMissing(error)) return { setUp: false, database: null, photos: null, warning: null };
    return { setUp: true, database: null, photos: null, warning: 'both' };
  }
  const parsed = parseOffsiteRecord(text);
  if (!parsed) return { setUp: true, database: null, photos: null, warning: 'both' };
  return { setUp: true, database: parsed.database, photos: parsed.photos, warning: offsiteWarning(parsed, nowMs) };
};
