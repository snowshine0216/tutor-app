// Bounded in-memory idempotency cache for client-chosen UUIDs on task create and edit routes.
import type { Db } from '../store/db';

const MAX_ENTRIES = 5_000;

type Cached<T> = { fingerprint: string; value: T };
type CacheState = { creates: Map<string, Cached<unknown>>; edits: Map<string, Cached<unknown>> };

const caches = new WeakMap<Db, CacheState>();

const getCache = (db: Db): CacheState => {
  const existing = caches.get(db);
  if (existing) return existing;
  const fresh: CacheState = { creates: new Map(), edits: new Map() };
  caches.set(db, fresh);
  return fresh;
};

const putCached = (map: Map<string, Cached<unknown>>, key: string, entry: Cached<unknown>) => {
  if (map.has(key)) map.delete(key);
  else if (map.size >= MAX_ENTRIES) map.delete(map.keys().next().value!);
  map.set(key, entry);
};

const stableFingerprint = (value: Record<string, unknown>): string =>
  JSON.stringify(Object.keys(value).sort().map((k) => [k, value[k]]));

const checkCreateId = <T,>(db: Db, id: string, fingerprint: string): 'miss' | 'conflict' | { hit: T } => {
  const cached = getCache(db).creates.get(id);
  if (!cached) return 'miss';
  return cached.fingerprint === fingerprint ? { hit: cached.value as T } : 'conflict';
};

export const saveCreateId = (db: Db, id: string, fingerprint: string, value: unknown): void => {
  putCached(getCache(db).creates, id, { fingerprint, value });
};

const checkEditId = <T,>(db: Db, newId: string, fingerprint: string): 'miss' | 'conflict' | { hit: T } => {
  const cached = getCache(db).edits.get(newId);
  if (!cached) return 'miss';
  return cached.fingerprint === fingerprint ? { hit: cached.value as T } : 'conflict';
};

export const saveEditId = (db: Db, newId: string, fingerprint: string, value: unknown): void => {
  putCached(getCache(db).edits, newId, { fingerprint, value });
};

type IdempCheck<T> = { fp: string; hit?: { ok: true; value: T } | { ok: false; code: 'bad_request' } };

export const resolveClientId = <T,>(
  db: Db, kind: 'create' | 'edit', id: string | undefined, payload: Record<string, unknown>, exists: (id: string) => boolean,
): IdempCheck<T> => {
  if (!id) return { fp: '' };
  const fp = stableFingerprint(payload);
  const seen = kind === 'create' ? checkCreateId<T>(db, id, fp) : checkEditId<T>(db, id, fp);
  if (seen === 'conflict') return { fp, hit: { ok: false, code: 'bad_request' } };
  if (seen !== 'miss') return { fp, hit: { ok: true, value: seen.hit } };
  return exists(id) ? { fp, hit: { ok: false, code: 'bad_request' } } : { fp };
};
