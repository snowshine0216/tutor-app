import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DiaryPutBody, DiaryRange } from '../diary/api';
import { createDiaryStore } from '../diary/store';
import { attachDiaryListeners } from '../diary/useDiary';
import { TaskRequestError, type Task, type Week } from '../today/api';
import { deferred, task } from '../today/fixtures.test-helper';
import { buildRequest, formFor } from '../today/form';
import { submitParentSave, type ParentSaveAccess } from '../today/parent-submit';
import { createTodayStore } from '../today/store';
import { unsavedItems } from '../today/unsaved';
import { attachTodayListeners } from '../today/useToday';
import { taskKey } from '../today/writes';
import { rangeLoadStatus, weekLoadFor } from './totals';

const DAY = '2026-12-28';
const NEXT = '2026-12-29';
const NOV = '2026-11-30';
const DEC14 = '2026-12-14';
const DEC21 = '2026-12-21';
const JAN04 = '2027-01-04';
const flush = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); };
const weekOf = (day: string, tasks: Task[] = [task]): Week => ({ days: [{ day, tasks }] });
const diaryOf = (day: string, text = '日记'): DiaryRange => ({ days: [{ day, text, version: 1 }] });

const makeDom = () => {
  const docL = new Map<string, Set<() => void>>();
  const winL = new Map<string, Set<() => void>>();
  const on = (m: Map<string, Set<() => void>>) => (n: string, f: () => void) => { m.set(n, new Set([...(m.get(n) ?? []), f])); };
  const off = (m: Map<string, Set<() => void>>) => (n: string, f: () => void) => { m.get(n)?.delete(f); };
  const emit = (m: Map<string, Set<() => void>>, n: string) => m.get(n)?.forEach((f) => f());
  const doc = { visibilityState: 'visible', addEventListener: on(docL), removeEventListener: off(docL) };
  const win = { addEventListener: on(winL), removeEventListener: off(winL) };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', win);
  return { focus: () => emit(winL, 'focus') };
};

const makeAccess = (store: ReturnType<typeof createTodayStore>): ParentSaveAccess => ({
  running: { current: false }, revision: { current: 0 }, mounted: { current: true },
  setBusy: vi.fn(), setFeedback: vi.fn(), close: vi.fn(), store,
});

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const checkDayShownRefusals = async () => {
  const gonePut = deferred<Task>();
  const store = createTodayStore({ get: async (d) => weekOf(d, [task]), put: () => gonePut.promise }, DAY);
  store.show(DAY); await flush();
  store.setDayShown(false);
  store.actions(DAY, task).set({ done: true, minutes: 15 });
  gonePut.reject(new TaskRequestError(409)); await flush();
  expect(store.snapshot().goneNotice).toBeUndefined();
  expect(store.snapshot().goneRecords).toMatchObject([{ day: DAY, title: task.title, lost: ['做完了', '15 分钟'] }]);
};

const checkDayShownAllNotices = async () => {
  const store = createTodayStore({
    get: async (d) => weekOf(d, [task]), put: async () => { throw new TaskRequestError(500); },
    shrink: async () => ({ base64: 'YQ==', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,YQ==' }),
    postPhoto: async () => { throw new TaskRequestError(500); },
  }, DAY);
  store.show(DAY); await flush(); store.setDayShown(false);
  store.actions(DAY, task).set({ done: true });
  await store.photoActions(DAY, task).pick(new File([new Uint8Array([1])], 'a.jpg', { type: 'image/jpeg' }));
  await flush();
  const draft = { ...formFor(DAY), title: '新任务' };
  await submitParentSave(makeAccess(store), { key: 'add-1', day: DAY, request: buildRequest(draft, DAY).request!, deleting: false, draft }, async () => { throw new TaskRequestError(500); });
  const diaryEntries = { [DAY]: { text: '未保存', version: 0, dirty: true, composing: false, status: 'failed' as const, mergedNotice: false } };
  expect(unsavedItems(store.snapshot(), diaryEntries).map((i) => i.kind).sort()).toEqual(['diary', 'failed', 'parent', 'photo']);
  store.setDayShown(true);
  expect(unsavedItems(store.snapshot(), diaryEntries).map((i) => i.kind)).toEqual(['parent']);
};

describe('T165 dayShown flag and unified notices', () => {
  it('lists refused mark, failed save, refused parent save, failed photo and diary when dayShown is false', { meta: { guards: ['R396.11'] } }, async () => {
    await checkDayShownRefusals();
    await checkDayShownAllNotices();
  });

  it('never duplicates entries in the single unsaved list across views', { meta: { guards: ['R396.12'] } }, async () => {
    const store = createTodayStore({ get: async (d) => weekOf(d, [task]), put: async () => { throw new TaskRequestError(500); } }, DAY);
    store.show(DAY); await flush();
    store.actions(DAY, task).set({ done: true }); await flush();
    store.setDayShown(false);
    const diaryEntries = { [DAY]: { text: '日记', version: 0, dirty: true, composing: false, status: 'failed' as const, mergedNotice: false } };
    const keys = unsavedItems(store.snapshot(), diaryEntries).map((i) => `${i.kind}:${i.key}`);
    expect(keys).toEqual([`failed:${taskKey(DAY, task.id)}`, `diary:${DAY}`]);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

const checkQuickMonthDiary = async () => {
  const g1 = deferred<DiaryRange>();
  const g2 = deferred<DiaryRange>();
  const get = vi.fn().mockReturnValueOnce(g1.promise).mockReturnValueOnce(g2.promise).mockResolvedValue({ days: [] });
  const diary = createDiaryStore({ get, put: async () => { throw new Error('offline'); } }, DAY);
  diary.show(DAY); await flush();
  diary.watchWeeks([DEC14]); diary.watchWeeks([JAN04]); diary.watchWeeks([DEC14]);
  g1.resolve(diaryOf(DEC14, 'old')); g2.resolve(diaryOf(JAN04, 'jan')); await flush();
  expect(diary.snapshot().weeks[DEC14]?.load).toBe('ready');
};

const checkLeaveWhileLoading = async () => {
  const slow = deferred<DiaryRange>();
  const d2 = createDiaryStore({
    get: vi.fn().mockReturnValueOnce(slow.promise).mockResolvedValue({ days: [] }),
    put: async () => { throw new Error('offline'); },
  }, DAY);
  d2.show(DAY); d2.type(DAY, '没发出去', false); d2.flush(DAY); await flush();
  d2.leave(); slow.resolve(diaryOf(DAY, 'server')); await flush();
  d2.show(DAY); await flush();
  expect(d2.snapshot().weeks[DAY]?.load).toBe('ready');
  expect(d2.snapshot().entries[DAY]?.text).toBe('没发出去');
};

const checkParentMarksOldWeeks = async () => {
  const get = vi.fn(async (d: string) => weekOf(d, [task]));
  const store = createTodayStore({ get, put: async () => task }, DAY);
  const diary = createDiaryStore({ get: async (d) => diaryOf(d), put: async (d, b: DiaryPutBody) => ({ day: d, text: b.text, version: 1, merged: false }) }, DAY);
  store.show(DAY); store.watchWeeks([DEC14, DEC21, DAY, JAN04]);
  diary.show(DAY); diary.watchWeeks([DEC14, DEC21, DAY, JAN04]); await flush();
  store.watchWeeks([]); store.refresh(); await flush();
  expect(store.snapshot().weeks[DEC14]?.load).toBe('loading');
  expect(store.snapshot().weeks[JAN04]?.load).toBe('loading');
  expect(weekLoadFor(store.snapshot(), diary.snapshot(), DEC14)).toBe('loading');
  expect(rangeLoadStatus([DEC14, DAY], store.snapshot(), diary.snapshot()).status).toBe('loading');
  const before = get.mock.calls.length;
  store.watchWeeks([DEC14, DEC21, DAY, JAN04]); await flush();
  expect(get.mock.calls.slice(before).map(([f]) => f).sort()).toEqual([DEC14, DEC21, JAN04]);
  return store;
};

describe('T165 week invalidation, reload on return and stuck loading', () => {
  it('marks off-screen affected weeks old after parent add, day edit/delete and onward edit/delete', { meta: { guards: ['R396.14'] } }, async () => {
    const store = await checkParentMarksOldWeeks();
    store.watchWeeks([]); store.refresh({ id: task.id, day: DAY, scope: 'onward' }); await flush();
    expect(store.snapshot().weeks[DEC14]?.load).toBe('ready');
    expect(store.snapshot().weeks[JAN04]?.load).toBe('loading');
    store.watchWeeks([DEC14, DAY, JAN04]); await flush();
    store.watchWeeks([]); store.refresh({ id: task.id, day: DEC21, scope: 'day' }); await flush();
    expect(store.snapshot().weeks[DEC21]?.load).toBe('loading');
    expect(store.snapshot().weeks[DEC14]?.load).toBe('ready');
    expect(store.snapshot().weeks[JAN04]?.load).toBe('ready');
  });

  it('reloads all on-screen weeks on return and marks other loaded weeks old for tasks and diary', { meta: { guards: ['R396.15'] } }, async () => {
    const taskGet = vi.fn(async (d: string) => weekOf(d, []));
    const diaryGet = vi.fn(async (d: string) => diaryOf(d, ''));
    const store = createTodayStore({ get: taskGet, put: async () => task }, DAY);
    const diary = createDiaryStore({ get: diaryGet, put: async (d, b) => ({ day: d, text: b.text, version: 1, merged: false }) }, DAY);
    store.show(DAY); diary.show(DAY);
    store.watchWeeks([NOV]); diary.watchWeeks([NOV]); await flush();
    store.watchWeeks([DEC14, DEC21]); diary.watchWeeks([DEC14, DEC21]); await flush();
    taskGet.mockClear(); diaryGet.mockClear();
    store.suspend(); diary.suspend(); store.show(DAY); diary.show(DAY); await flush();
    expect(taskGet.mock.calls.map(([f]) => f).sort()).toEqual([DEC14, DEC21, DAY]);
    expect(diaryGet.mock.calls.map(([f]) => f).sort()).toEqual([DEC14, DEC21, DAY]);
    expect(store.snapshot().weeks[NOV]?.load).toBe('loading');
    expect(diary.snapshot().weeks[NOV]?.load).toBe('loading');
  });

  it('never leaves a week stuck at loading after quick month changes or leaving with a waiting diary', { meta: { guards: ['R396.16'] } }, async () => {
    await checkQuickMonthDiary();
    await checkLeaveWhileLoading();
  });
});

const checkMidnightRollover = async () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 28, 23, 59, 40));
  const dom = makeDom();
  const taskGet = vi.fn(async (d: string) => weekOf(d, [task]));
  const diaryGet = vi.fn(async (d: string) => diaryOf(d, ''));
  const store = createTodayStore({ get: taskGet, put: async () => task }, DAY);
  const diary = createDiaryStore({ get: diaryGet, put: async (d, b) => ({ day: d, text: b.text, version: 1, merged: false }) }, DAY);
  const detachT = attachTodayListeners(store); const detachD = attachDiaryListeners(diary);
  try {
    await flush(); taskGet.mockClear(); diaryGet.mockClear();
    await vi.advanceTimersByTimeAsync(15_000);
    expect(taskGet).not.toHaveBeenCalled(); expect(diaryGet).not.toHaveBeenCalled();
    vi.setSystemTime(new Date(2026, 11, 29, 0, 0, 10)); await vi.advanceTimersByTimeAsync(60_000);
    expect([store.snapshot().today, store.snapshot().day, diary.snapshot().today]).toEqual([NEXT, NEXT, NEXT]);
    store.actions(NEXT, task).type('note', '还没存');
    vi.setSystemTime(new Date(2026, 11, 30, 8, 0, 0)); dom.focus();
    expect([store.snapshot().today, store.snapshot().day, store.snapshot().entries[taskKey(NEXT, task.id)]?.pending.note]).toEqual(['2026-12-30', NEXT, '还没存']);
  } finally { detachT(); detachD(); }
};

describe('T165 midnight rollover', () => {
  it('advances today on an open page within a minute and after sleep without refetching unchanged days', { meta: { guards: ['R396.18'] } }, checkMidnightRollover);
});
