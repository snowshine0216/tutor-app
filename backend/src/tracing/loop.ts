// Non-overlapping background loop that exports usage rows to Phoenix and runs pending clears.
import type { Config } from '../config';
import type { Db } from '../store/db';
import { makeBatchSender } from './batch';
import { createPhoenixClient, type PhoenixClient } from './client';
import { collectSecrets } from './redact';
import type { TracingConfig } from './settings';
import { completeClear, getTraceExport, initTraceExport, readTraceStatus, type TraceStatus } from './state';

type Timer = { unref(): unknown };
export type TracingLoopOptions = {
  intervalMs?: number; maxBackoffMs?: number; clearRecheckMs?: number; timeoutMs?: number; batchSize?: number;
  now?: () => number; schedule?: (fn: () => void, ms: number) => Timer; cancel?: (timer: Timer) => void;
  logWarn?: (fields: Record<string, unknown>, msg: string) => void; fetcher?: typeof fetch;
};

type TracingLoopDeps = { db: Db; config: Config; tracing: TracingConfig } & TracingLoopOptions;
type TracingLoop = { stop: () => void; status: () => TraceStatus; runOnce: () => Promise<number> };
type ClearCheck = { clearAt: number; firstEmptyAt: number } | null;

const INTERVAL_MS = 10_000;
const MAX_BACKOFF_MS = 5 * 60_000;
const CLEAR_RECHECK_MS = 5_000;
const BATCH_SIZE = 50;

const backoffMs = (failures: number, base: number, max: number): number =>
  Math.min(base * 2 ** Math.min(Math.max(0, failures), 10), max);

const makeErrorTracker = (baseMs: number, maxMs: number, logWarn?: TracingLoopOptions['logWarn']) => {
  let failures = 0;
  let lastError: string | null = null;
  let reported: string | null = null;
  const note = (code: string | null, backoff = true): number => {
    lastError = code;
    if (code === null) { failures = 0; reported = null; return baseMs; }
    if (code !== reported) { reported = code; logWarn?.({ code }, 'phoenix tracing paused'); }
    if (!backoff) return baseMs;
    failures += 1;
    return backoffMs(failures, baseMs, maxMs);
  };
  return { note, get: () => lastError };
};

const recheckClear = async (
  db: Db, client: PhoenixClient, now: () => number, recheckMs: number, note: (c: string | null) => number,
  state: { current: ClearCheck }, clearAt: number, runFirst: (t: number) => Promise<number>,
): Promise<number> => {
  const elapsed = now() - (state.current?.firstEmptyAt ?? 0);
  if (elapsed < recheckMs) return recheckMs - elapsed;
  const empty = await client.checkEmpty(clearAt);
  if (empty.kind === 'error') return note(empty.code);
  if (!empty.empty) { state.current = null; return runFirst(clearAt); }
  completeClear(db, clearAt);
  state.current = null;
  return note(null);
};

const makeClearRunner = (
  db: Db, client: PhoenixClient, now: () => number, recheckMs: number, note: (c: string | null) => number,
) => {
  const state: { current: ClearCheck } = { current: null };
  const runFirst = async (clearAt: number): Promise<number> => {
    state.current = null;
    const del = await client.deleteTraces(clearAt);
    if (del.kind === 'error') return note(del.code);
    const empty = await client.checkEmpty(clearAt);
    if (empty.kind === 'error') return note(empty.code);
    if (!empty.empty) return note(null);
    state.current = { clearAt, firstEmptyAt: now() };
    note(null);
    return recheckMs;
  };
  return (clearAt: number) => (state.current?.clearAt === clearAt
    ? recheckClear(db, client, now, recheckMs, note, state, clearAt, runFirst)
    : runFirst(clearAt));
};

const makeTick = (
  db: Db,
  runClear: (clearAt: number) => Promise<number>,
  send: (dbId: string, lastId: number) => Promise<{ kind: 'ok' } | { kind: 'pending'; code: string | null } | { kind: 'error'; code: string }>,
  note: (c: string | null, backoff?: boolean) => number,
  baseMs: number,
) => async (): Promise<number> => {
  try {
    const state = getTraceExport(db);
    if (!state) return baseMs;
    if (state.clearAt !== null) return await runClear(state.clearAt);
    const res = await send(state.dbId, state.lastId);
    if (res.kind === 'ok') return note(null);
    return note(res.code, res.kind === 'error');
  } catch { return note('unexpected'); }
};

const makeScheduler = (baseMs: number, tick: () => Promise<number>, d: TracingLoopDeps, abort: AbortController) => {
  const schedule = d.schedule ?? ((fn, ms) => setTimeout(fn, ms));
  const cancel = d.cancel ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>));
  let stopped = false;
  let inFlight: Promise<number> | null = null;
  let timer: Timer | undefined;
  const scheduleNext = (ms: number) => { if (!stopped) { timer = schedule(() => { void runOnce(); }, ms); timer.unref(); } };
  const runOnce = (): Promise<number> => {
    if (stopped) return Promise.resolve(baseMs);
    inFlight ??= tick().then((delay) => { scheduleNext(delay); return delay; }).finally(() => { inFlight = null; });
    return inFlight;
  };
  scheduleNext(baseMs);
  return { runOnce, stop: () => { stopped = true; if (timer) cancel(timer); abort.abort(); } };
};

export const startTracingLoop = (d: TracingLoopDeps): TracingLoop => {
  initTraceExport(d.db);
  const baseMs = d.intervalMs ?? INTERVAL_MS;
  const abort = new AbortController();
  const client = createPhoenixClient({ ...d.tracing, timeoutMs: d.timeoutMs, fetcher: d.fetcher, signal: abort.signal });
  const errors = makeErrorTracker(baseMs, d.maxBackoffMs ?? MAX_BACKOFF_MS, d.logWarn);
  const runClear = makeClearRunner(d.db, client, d.now ?? (() => Date.now()), d.clearRecheckMs ?? CLEAR_RECHECK_MS, errors.note);
  const send = makeBatchSender(d.db, client, d.config, collectSecrets(d.config), d.batchSize ?? BATCH_SIZE);
  const ctrl = makeScheduler(baseMs, makeTick(d.db, runClear, send, errors.note, baseMs), d, abort);
  return { stop: ctrl.stop, status: () => readTraceStatus(d.db, true, errors.get()), runOnce: ctrl.runOnce };
};
