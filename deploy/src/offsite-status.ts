import { chmodSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { readText, writeAtomic } from './files.ts';
import type { OffsiteCode, OffsiteKind } from './offsite-errors.ts';

export type OffsiteEntry = { at: string; bytes: number };
export type OffsiteErrorInfo = { kind: OffsiteKind; code: OffsiteCode; at: string };

export type OffsiteStatus = {
  schema: 1;
  since: string;
  database: OffsiteEntry | null;
  photos: OffsiteEntry | null;
  lastError: OffsiteErrorInfo | null;
};

export type StatusReadResult =
  | { kind: 'missing' }
  | { kind: 'damaged' }
  | { kind: 'ok'; status: OffsiteStatus };

const CODES: readonly string[] = ['settings', 'source', 'pack', 'encrypt', 'upload', 'check'];
const KINDS: readonly string[] = ['database', 'photos'];

const isIso = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && Number.isFinite(Date.parse(value));

const isEntry = (value: unknown): value is OffsiteEntry | null => {
  if (value === null) return true;
  if (typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  return isIso(entry.at) && typeof entry.bytes === 'number' && Number.isFinite(entry.bytes) && entry.bytes >= 0;
};

const isErrorInfo = (value: unknown): value is OffsiteErrorInfo | null => {
  if (value === null) return true;
  if (typeof value !== 'object') return false;
  const info = value as Record<string, unknown>;
  return KINDS.includes(String(info.kind)) && CODES.includes(String(info.code)) && isIso(info.at);
};

export const parseOffsiteStatus = (text: string): OffsiteStatus | 'damaged' => {
  try {
    const raw = JSON.parse(text) as Record<string, unknown>;
    if (!raw || raw.schema !== 1 || !isIso(raw.since)) return 'damaged';
    if (!isEntry(raw.database) || !isEntry(raw.photos) || !isErrorInfo(raw.lastError)) return 'damaged';
    return {
      schema: 1,
      since: raw.since,
      database: raw.database,
      photos: raw.photos,
      lastError: raw.lastError,
    };
  } catch { return 'damaged'; }
};

export const readOffsiteStatus = (path: string): StatusReadResult => {
  const text = readText(path);
  if (text === undefined) return { kind: 'missing' };
  const parsed = parseOffsiteStatus(text);
  return parsed === 'damaged' ? { kind: 'damaged' } : { kind: 'ok', status: parsed };
};

export const recordSuccess = (
  prev: OffsiteStatus | null,
  kind: OffsiteKind,
  bytes: number,
  now: Date,
): OffsiteStatus => {
  const at = now.toISOString();
  const clearError = prev?.lastError?.kind === kind;
  return {
    schema: 1,
    since: prev?.since ?? at,
    database: kind === 'database' ? { at, bytes } : (prev?.database ?? null),
    photos: kind === 'photos' ? { at, bytes } : (prev?.photos ?? null),
    lastError: clearError ? null : (prev?.lastError ?? null),
  };
};

export const recordFailure = (
  prev: OffsiteStatus | null,
  kind: OffsiteKind,
  code: OffsiteCode,
  now: Date,
): OffsiteStatus => {
  const at = now.toISOString();
  return {
    schema: 1,
    since: prev?.since ?? at,
    database: prev?.database ?? null,
    photos: prev?.photos ?? null,
    lastError: { kind, code, at },
  };
};

export const writeOffsiteStatus = (path: string, status: OffsiteStatus): void => {
  const dir = dirname(path);
  mkdirSync(dir, { recursive: true, mode: 0o755 });
  chmodSync(dir, 0o755);
  writeAtomic(path, `${JSON.stringify(status)}\n`);
  chmodSync(path, 0o644);
};

export const formatOffsiteStatusLines = (result: StatusReadResult): string[] => {
  if (result.kind === 'missing') return ['offsite not set up'];
  if (result.kind === 'damaged') return ['offsite damaged'];
  const db = result.status.database?.at ?? 'never';
  const photos = result.status.photos?.at ?? 'never';
  return [`offsite database ${db}`, `offsite photos ${photos}`];
};
