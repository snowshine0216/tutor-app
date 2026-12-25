// Batch sending with poison-row isolation: falls back to single-row mode after unrecognised 4xx or 3 missing ticks.
import type { Config } from '../config';
import type { Db } from '../store/db';
import type { PhoenixClient } from './client';
import { redactValue } from './redact';
import { rowToSpan, type PhoenixSpan } from './span';
import { advanceLastId, readUsageBatch, recordSkipped } from './state';

type Item = { id: number; span: PhoenixSpan };
type BatchOutcome =
  | { kind: 'done'; maxId: number; skipped: number }
  | { kind: 'pending' }
  | { kind: 'bad_payload'; code: string }
  | { kind: 'error'; code: string };

type SendResult = { kind: 'ok' } | { kind: 'pending'; code: string | null } | { kind: 'error'; code: string };
type IsolateState = { endId: number | null; batchKey: string; batchMisses: number; rowMisses: Record<string, number> };

const MAX_MISSING_TRIES = 3;

const verifyBatch = async (client: PhoenixClient, ids: readonly string[], maxId: number, skipped: number): Promise<BatchOutcome> => {
  if (ids.length === 0) return { kind: 'done', maxId, skipped };
  const res = await client.fetchSpanIds(ids);
  if (res.kind === 'error') return res;
  const found = new Set(res.ids);
  return ids.every((id) => found.has(id)) ? { kind: 'done', maxId, skipped } : { kind: 'pending' };
};

const sendItems = async (client: PhoenixClient, items: readonly Item[]): Promise<BatchOutcome> => {
  const maxId = items[items.length - 1].id;
  const step = async (remaining: readonly Item[], skipped: number): Promise<BatchOutcome> => {
    if (remaining.length === 0) return { kind: 'done', maxId, skipped };
    const post = await client.postSpans(remaining.map((x) => x.span));
    if (post.kind === 'error' || post.kind === 'bad_payload') return post;
    if (post.kind === 'accepted') return verifyBatch(client, remaining.map((x) => x.span.context.span_id), maxId, skipped);
    const dups = new Set(post.duplicateIds);
    const bad = new Set(post.invalidIds);
    const next = remaining.filter((x) => !dups.has(x.span.context.span_id) && !bad.has(x.span.context.span_id));
    if (next.length === remaining.length) return { kind: 'bad_payload', code: 'http_400' };
    return step(next, skipped + remaining.filter((x) => bad.has(x.span.context.span_id)).length);
  };
  return step(items, 0);
};

const skipRow = (db: Db, state: IsolateState, item: Item): void => {
  delete state.rowMisses[item.span.context.span_id];
  recordSkipped(db, 1);
  advanceLastId(db, item.id);
};

const sendOneRow = async (db: Db, client: PhoenixClient, state: IsolateState, item: Item): Promise<SendResult> => {
  const out = await sendItems(client, [item]);
  if (out.kind === 'error') return out;
  if (out.kind === 'bad_payload') { skipRow(db, state, item); return { kind: 'ok' }; }
  if (out.kind === 'done') {
    delete state.rowMisses[item.span.context.span_id];
    recordSkipped(db, out.skipped);
    advanceLastId(db, out.maxId);
    return { kind: 'ok' };
  }
  const key = item.span.context.span_id;
  const tries = (state.rowMisses[key] ?? 0) + 1;
  state.rowMisses[key] = tries;
  if (tries >= MAX_MISSING_TRIES) { skipRow(db, state, item); return { kind: 'ok' }; }
  return { kind: 'pending', code: tries === 1 ? null : 'not_stored' };
};

const runSingleMode = async (
  db: Db, client: PhoenixClient, state: IsolateState, toItems: (afterId: number, limit: number) => Item[], afterId: number,
): Promise<SendResult> => {
  const rows = toItems(afterId, 1);
  if (rows.length === 0 || (state.endId !== null && rows[0].id > state.endId)) {
    state.endId = null;
    return { kind: 'ok' };
  }
  const res = await sendOneRow(db, client, state, rows[0]);
  if (res.kind !== 'ok') return res;
  if (state.endId !== null && rows[0].id >= state.endId) { state.endId = null; return { kind: 'ok' }; }
  return runSingleMode(db, client, state, toItems, rows[0].id);
};

const noteBatchMiss = (state: IsolateState, firstId: number, maxId: number): SendResult => {
  const key = `${firstId}:${maxId}`;
  const misses = state.batchKey === key ? state.batchMisses + 1 : 1;
  state.batchKey = key;
  if (misses >= MAX_MISSING_TRIES) { state.batchMisses = 0; state.endId = maxId; return { kind: 'pending', code: 'not_stored' }; }
  state.batchMisses = misses;
  return { kind: 'pending', code: misses === 1 ? null : 'not_stored' };
};

const handleBatchOutcome = async (
  db: Db, client: PhoenixClient, state: IsolateState, toItems: (afterId: number, limit: number) => Item[],
  items: readonly Item[], lastId: number, out: BatchOutcome,
): Promise<SendResult> => {
  if (out.kind === 'error') return out;
  if (out.kind === 'done') {
    state.batchMisses = 0;
    recordSkipped(db, out.skipped);
    advanceLastId(db, out.maxId);
    return { kind: 'ok' };
  }
  const maxId = items[items.length - 1].id;
  if (out.kind === 'bad_payload') {
    if (items.length === 1) { skipRow(db, state, items[0]); return { kind: 'ok' }; }
    state.endId = maxId;
    return runSingleMode(db, client, state, toItems, lastId);
  }
  return noteBatchMiss(state, items[0].id, maxId);
};

export const makeBatchSender = (db: Db, client: PhoenixClient, config: Config, secrets: readonly string[], batchSize: number) => {
  const state: IsolateState = { endId: null, batchKey: '', batchMisses: 0, rowMisses: {} };
  const toItems = (afterId: number, limit: number): Item[] =>
    readUsageBatch(db, afterId, limit).map((r) => ({ id: r.id, span: redactValue(rowToSpan(r, dbIdOf.value, config), secrets) }));
  const dbIdOf = { value: '' };
  return async (dbId: string, lastId: number): Promise<SendResult> => {
    dbIdOf.value = dbId;
    if (state.endId !== null) return runSingleMode(db, client, state, toItems, lastId);
    const items = toItems(lastId, batchSize);
    if (items.length === 0) return { kind: 'ok' };
    return handleBatchOutcome(db, client, state, toItems, items, lastId, await sendItems(client, items));
  };
};
