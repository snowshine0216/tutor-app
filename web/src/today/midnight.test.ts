import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDiaryStore } from '../diary/store';
import { attachDiaryListeners } from '../diary/useDiary';
import { task } from './fixtures.test-helper';
import { canAutoAdvanceDay } from './midnight';
import { createTodayStore } from './store';
import { attachTodayListeners } from './useToday';

const DAY = '2026-12-28';
const NEXT = '2026-12-29';
const flush = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); };

const makeBus = () => {
  const map = new Map<string, Set<() => void>>();
  return {
    addEventListener: (n: string, f: () => void) => { const s = map.get(n) ?? new Set(); s.add(f); map.set(n, s); },
    removeEventListener: (n: string, f: () => void) => { map.get(n)?.delete(f); },
    emit: (n: string) => map.get(n)?.forEach((f) => f()),
    count: (n: string) => map.get(n)?.size ?? 0,
  };
};

const makeDom = () => {
  const docBus = makeBus();
  const winBus = makeBus();
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: docBus.addEventListener, removeEventListener: docBus.removeEventListener });
  vi.stubGlobal('window', { addEventListener: winBus.addEventListener, removeEventListener: winBus.removeEventListener });
  return {
    input: () => docBus.emit('input'),
    compositionUpdate: () => docBus.emit('compositionupdate'),
    visibility: () => docBus.emit('visibilitychange'),
    focus: () => winBus.emit('focus'),
    docCount: (n: string) => docBus.count(n),
  };
};

const makeStores = () => {
  const diaryPut = vi.fn(async (d: string, b: { text: string }) => ({ day: d, text: b.text, version: 1, merged: false }));
  const store = createTodayStore({ get: async (d) => ({ days: [{ day: d, tasks: [task] }] }), put: async () => task }, DAY);
  const diary = createDiaryStore({ get: async () => ({ days: [] }), put: diaryPut }, DAY);
  return { store, diary, diaryPut };
};

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const withMidnight = async (hour: number, min: number, sec: number, run: (ctx: {
  dom: ReturnType<typeof makeDom>; store: ReturnType<typeof makeStores>['store'];
  diary: ReturnType<typeof makeStores>['diary']; diaryPut: ReturnType<typeof makeStores>['diaryPut'];
}) => Promise<void>) => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 28, hour, min, sec));
  const dom = makeDom();
  const stores = makeStores();
  const detachT = attachTodayListeners(stores.store);
  const detachD = attachDiaryListeners(stores.diary);
  try { await flush(); await run({ dom, ...stores }); }
  finally { detachT(); detachD(); }
  expect([dom.docCount('input'), dom.docCount('compositionupdate')]).toEqual([0, 0]);
};

const checkTypingAndPause = () => withMidnight(23, 59, 40, async ({ dom, store, diary, diaryPut }) => {
  diary.type(DAY, '今天我', false); dom.input();
  await vi.advanceTimersByTimeAsync(30_000);
  expect([store.snapshot().today, store.snapshot().day, diary.snapshot().today, diary.snapshot().day]).toEqual([DAY, DAY, DAY, DAY]);
  await vi.advanceTimersByTimeAsync(10_000); dom.focus();
  expect([store.snapshot().today, diary.snapshot().today]).toEqual([DAY, DAY]);
  diary.type(DAY, '今天我去玩了', false); dom.input();
  await vi.advanceTimersByTimeAsync(1_000);
  expect(diaryPut).toHaveBeenLastCalledWith(DAY, expect.objectContaining({ text: '今天我去玩了' }), expect.anything());
  await vi.advanceTimersByTimeAsync(89_000);
  expect([store.snapshot().today, diary.snapshot().today]).toEqual([NEXT, NEXT]);
  expect(diary.snapshot().entries[DAY]?.text).toBe('今天我去玩了');
});

const checkCompositionSleepAndShow = () => withMidnight(23, 59, 50, async ({ dom, store, diary }) => {
  dom.compositionUpdate();
  await vi.advanceTimersByTimeAsync(30_000);
  expect([store.snapshot().today, diary.snapshot().today]).toEqual([DAY, DAY]);
  dom.compositionUpdate();
  await vi.advanceTimersByTimeAsync(30_000);
  expect([store.snapshot().today, diary.snapshot().today]).toEqual([DAY, DAY]);
  await vi.advanceTimersByTimeAsync(30_000);
  expect([store.snapshot().today, diary.snapshot().today]).toEqual([NEXT, NEXT]);
  dom.input();
  vi.setSystemTime(new Date(2026, 11, 30, 8, 0, 0)); dom.focus();
  expect([store.snapshot().today, diary.snapshot().today]).toEqual(['2026-12-30', '2026-12-30']);
  dom.input();
  vi.setSystemTime(new Date(2026, 11, 31, 0, 0, 5)); dom.visibility();
  expect([store.snapshot().today, diary.snapshot().today]).toEqual(['2026-12-31', '2026-12-31']);
});

describe('midnight typing pause', () => {
  it('waits 60s after input or compositionupdate on interval and focus while show still advances', { meta: { guards: ['R396.22'] } }, async () => {
    expect(canAutoAdvanceDay(10_000, undefined)).toBe(true);
    expect(canAutoAdvanceDay(59_999, 0)).toBe(false);
    expect(canAutoAdvanceDay(60_000, 0)).toBe(true);
    expect(canAutoAdvanceDay(120_000, 30_000)).toBe(true);
    expect(canAutoAdvanceDay(1_000, 5_000)).toBe(true);
    await checkTypingAndPause();
    await checkCompositionSleepAndShow();
  });
});
