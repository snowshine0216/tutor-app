import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDb } from '../../../backend/src/store/db';
import { getDiaryRange, putDiaryDay } from '../../../backend/src/diary/store';
import type { DiaryPutBody, DiaryPutReply } from './api';
import { diaryStatusMessage } from './logic';
import { createDiaryStore } from './store';
import { applyPendingMerges } from './store-flight';
import { mergeLoadedWeek } from './store-weeks';

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
const deferred = <T,>(): Deferred<T> => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const flush = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); };
const DAY = '2026-12-29';

const makeTimerTracker = () => {
  const active = new Map<unknown, number>();
  const origSet = globalThis.setTimeout;
  const origClear = globalThis.clearTimeout;
  globalThis.setTimeout = Object.assign((fn: TimerHandler, ms?: number, ...args: unknown[]) => {
    const holder: { id?: unknown } = {};
    holder.id = origSet(() => { active.delete(holder.id); if (typeof fn === 'function') fn(...args); }, ms);
    active.set(holder.id, ms ?? 0);
    return holder.id as ReturnType<typeof setTimeout>;
  }, origSet);
  globalThis.clearTimeout = ((id?: ReturnType<typeof setTimeout>) => { active.delete(id); origClear(id); }) as typeof clearTimeout;
  return { count: () => active.size, restore: () => { globalThis.setTimeout = origSet; globalThis.clearTimeout = origClear; } };
};

const makeCheck1World = () => {
  const db = openDb(':memory:');
  const gates: (() => void)[] = [];
  const store = createDiaryStore({
    get: async (a, b) => getDiaryRange(db, a, b),
    put: async (d: string, b: DiaryPutBody) => {
      await new Promise<void>((r) => { gates.push(r); });
      const out = putDiaryDay(db, d, b);
      if (!out.ok) throw new Error('too_long');
      return out.value;
    },
  }, DAY);
  const go = async () => { gates.shift()?.(); await vi.advanceTimersByTimeAsync(10); };
  const server = () => getDiaryRange(db, DAY, DAY).days[0]?.text ?? '';
  return { db, store, go, server };
};

const runStaleCommittedRepro = async () => {
  const w = makeCheck1World();
  w.store.show(DAY); await vi.advanceTimersByTimeAsync(10);
  putDiaryDay(w.db, DAY, { text: '妈妈：她很棒', base: 0, writer: 'other', seq: 1 });
  w.store.type(DAY, '今天去公园', false); await vi.advanceTimersByTimeAsync(700);
  w.store.type(DAY, '今天去公园玩', false);
  await w.go(); await w.go(); await vi.advanceTimersByTimeAsync(2000); await w.go(); await w.go();
  expect(w.server()).toContain('妈妈：她很棒');
  const t = w.store.snapshot().entries[DAY]!.text;
  w.store.compose(DAY); w.store.type(DAY, `${t}le`, true);
  w.store.suspend(); await vi.advanceTimersByTimeAsync(10); await w.go(); await w.go();
  expect(w.server()).toContain('妈妈：她很棒');
  expect(w.server()).toContain('今天去公园玩');
};

const assertNoStaleCommitted = async () => {
  const merged = applyPendingMerges({
    text: '我写', serverText: '', version: 0, dirty: true, composing: false,
    committed: { value: '旧' }, status: 'idle', mergedNotice: false,
    pendingMerges: [{ sent: '我', merged: '我\n\n他', other: '他', version: 2 }],
  });
  expect(merged.committed).toBeUndefined();
  const loaded = mergeLoadedWeek({
    [DAY]: { text: '好', serverText: '好', version: 1, dirty: false, composing: false, committed: { value: '旧' }, status: 'saved', mergedNotice: false },
  }, { days: [{ day: DAY, text: '新', version: 2 }] });
  expect(loaded[DAY]!.committed).toBeUndefined();
  const first = deferred<DiaryPutReply>();
  const store = createDiaryStore({ get: async () => ({ days: [] }), put: () => first.promise }, DAY);
  store.show(DAY); await flush();
  store.type(DAY, '甲', false); store.flush(DAY);
  first.reject(new Error('offline')); await flush();
  store.retry(DAY);
  expect(store.snapshot().entries[DAY]!.committed).toBeUndefined();
};

const makeFlightStore = (gates: Deferred<DiaryPutReply>[], puts: DiaryPutBody[]) =>
  createDiaryStore({
    get: async () => ({ days: [] }),
    put: (_d, b) => {
      puts.push(b);
      const g = deferred<DiaryPutReply>();
      gates.push(g);
      return g.promise;
    },
  }, DAY);

const checkSendChosenAfterFlight = async (timers: ReturnType<typeof makeTimerTracker>) => {
  const gates: Deferred<DiaryPutReply>[] = [];
  const puts: DiaryPutBody[] = [];
  const store = makeFlightStore(gates, puts);
  store.show(DAY); await flush();
  store.type(DAY, '今天', false); store.flush(DAY);
  store.type(DAY, '今天去', false);
  store.compose(DAY); store.type(DAY, '今天去wan', true);
  gates[0]!.resolve({ day: DAY, text: '今天', version: 1, merged: false });
  await flush();
  expect(puts.map((p) => p.text)).toEqual(['今天', '今天去']);
  const status = diaryStatusMessage(store.snapshot().entries[DAY]);
  if (status === '正在保存…') expect(gates.length - 1 > 0 || timers.count() > 0).toBe(true);
  gates[1]!.resolve({ day: DAY, text: '今天去', version: 2, merged: false });
  await flush();
  expect(diaryStatusMessage(store.snapshot().entries[DAY])).not.toBe('正在保存…');
};

const checkDeferredMergeNotSaving = async (timers: ReturnType<typeof makeTimerTracker>) => {
  const [gates, puts]: [Deferred<DiaryPutReply>[], DiaryPutBody[]] = [[], []];
  const store = makeFlightStore(gates, puts);
  store.show(DAY); await flush();
  store.type(DAY, '今天', false); store.flush(DAY);
  store.type(DAY, '今天去', false);
  store.compose(DAY); store.type(DAY, '今天去wan', true);
  gates[0]!.resolve({ day: DAY, text: '今天\n\n妈妈：好', version: 2, merged: true, other: '妈妈：好' }); await flush();
  const entry = store.snapshot().entries[DAY]!;
  expect(entry.inFlight).toBeUndefined();
  expect(puts.map((p) => p.text)).toEqual(['今天']);
  expect(timers.count()).toBe(0);
  expect(diaryStatusMessage(entry)).not.toBe('正在保存…');
  expect(entry.text).toBe('今天去wan');
  store.type(DAY, '今天去玩', false); await flush();
  const after = store.snapshot().entries[DAY]!.text;
  expect(after).toContain('妈妈：好');
  expect(after).toContain('今天去玩');
};

describe('T164 check 1 and 2 diary repairs', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('keeps other device text when hiding during composition after a merge and never retains stale committed', { meta: { guards: ['R392.21'] } }, async () => {
    vi.useFakeTimers();
    await runStaleCommittedRepro();
    await assertNoStaleCommitted();
  });

  it('sends waiting chosen text after flight while composing and shows 正在保存… only with a live request or timer', { meta: { guards: ['R392.22'] } }, async () => {
    const timers = makeTimerTracker();
    try {
      await checkSendChosenAfterFlight(timers);
      await checkDeferredMergeNotSaving(timers);
    } finally { timers.restore(); }
  });
});
