import { describe, expect, it, vi } from 'vitest';
import { createDiaryStore } from '../diary/store';
import type { DiaryRange } from '../diary/api';
import { createTodayStore } from '../today/store';
import type { Task, Week } from '../today/api';
import { deferred, task } from '../today/fixtures.test-helper';

const flushMicro = () => Promise.resolve().then(() => Promise.resolve());

const makePending = <T,>() => {
  const pending = new Map<string, ReturnType<typeof deferred<T>>>();
  const get = vi.fn<(from: string, to: string) => Promise<T>>().mockImplementation((from) => {
    const d = deferred<T>();
    pending.set(`${from}#${pending.size}`, d);
    return d.promise;
  });
  return { get, pending };
};

const makeTodayHarness = () => {
  const { get, pending } = makePending<Week>();
  const put = vi.fn(async (_id: string, _d: string, patch: Partial<Task>) => ({ ...task, ...patch }));
  const store = createTodayStore({ get, put }, '2026-12-28');
  return { store, get, pending };
};

const makeDiaryHarness = () => {
  const { get, pending } = makePending<DiaryRange>();
  const store = createDiaryStore({ get, put: async (d, b) => ({ day: d, text: b.text, version: 1, merged: false }) }, '2026-12-28');
  return { store, get, pending };
};

describe('multi-week loading for month view', () => {
  it('loads each watched week once, ignores late answers for other months and does not reload all weeks on save', { meta: { guards: ['R396.7'] } }, async () => {
    const { store, get, pending } = makeTodayHarness();
    store.show('2026-12-28');
    store.watchWeeks(['2026-12-14', '2026-12-21', '2026-12-28']);
    store.watchWeeks(['2026-12-14', '2026-12-21', '2026-12-28']);
    expect(get.mock.calls.map(([from]) => from)).toEqual(['2026-12-28', '2026-12-14', '2026-12-21']);
    store.actions('2026-12-28', task).set({ done: true });
    pending.get('2026-12-14#1')!.resolve({ days: [{ day: '2026-12-14', tasks: [task] }] });
    pending.get('2026-12-21#2')!.resolve({ days: [{ day: '2026-12-21', tasks: [] }] });
    await flushMicro();
    expect(get.mock.calls.map(([from]) => from)).toEqual(['2026-12-28', '2026-12-14', '2026-12-21']);
    store.watchWeeks(['2026-11-02']);
    const novCall = [...pending.entries()].find(([k]) => k.startsWith('2026-11-02'))![1];
    store.watchWeeks(['2026-10-05']);
    novCall.resolve({ days: [{ day: '2026-11-02', tasks: [task] }] });
    await flushMicro();
    expect(store.snapshot().weeks['2026-11-02']?.data).toBeUndefined();
  });

  it('does the same for the diary store and retries failed weeks once at a time', async () => {
    const { store, get, pending } = makeDiaryHarness();
    store.show('2026-12-28');
    store.watchWeeks(['2026-12-14', '2026-12-21', '2026-12-28']);
    store.watchWeeks(['2026-12-14', '2026-12-21', '2026-12-28']);
    store.type('2026-12-28', '你好', false); store.flush('2026-12-28');
    pending.get('2026-12-14#1')!.resolve({ days: [{ day: '2026-12-14', text: '旧日记', version: 1 }] });
    await flushMicro(); expect(store.snapshot().entries['2026-12-14']?.text).toBe('旧日记');
    pending.get('2026-12-21#2')!.reject(new Error('offline')); await flushMicro();
    const before = get.mock.calls.length;
    store.retryWeek('2026-12-21'); store.retryWeek('2026-12-21');
    expect(get.mock.calls.length).toBe(before + 1);
    store.watchWeeks(['2026-11-02']);
    const novCall = [...pending.entries()].find(([k]) => k.startsWith('2026-11-02'))![1];
    store.watchWeeks(['2026-10-05']);
    novCall.resolve({ days: [{ day: '2026-11-02', text: '迟到', version: 1 }] });
    await flushMicro(); expect(store.snapshot().entries['2026-11-02']).toBeUndefined();
  });
});
