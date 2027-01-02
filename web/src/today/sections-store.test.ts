import { describe, expect, it, vi } from 'vitest';
import type { Task, Week } from './api';
import { formFor, buildRequest } from './form';
import { createTodayStore } from './store';
import type { SectionApi } from './sections-api';
import { TaskRequestError } from './api';
import { isFormDirty } from './unsaved';

const day = '2026-12-28';
const nextWeek = '2027-01-04';
const sec1 = { id: 's1', name: '晨读', sort: 1 };
const sec2 = { id: 's2', name: '晚练', sort: 2 };

const mkTask = (id: string, title: string, over: Partial<Task> = {}): Task => ({
  id, title, subject: 'math', detail: '', repeat: 'daily', weekdays: [], startDay: day, endDay: null,
  done: false, minutes: null, difficulty: null, note: '', sectionId: null, manualOrder: null, ...over,
});

const mkWeek = (d: string, tasks: Task[], sections = [sec1]): Week => ({
  days: [{ day: d, tasks }], sections,
});

const makeStore = (weeks: Record<string, Week>, sectionApi?: SectionApi) =>
  createTodayStore({
    get: async (from) => weeks[from] ?? { days: [{ day: from, tasks: [] }], sections: [sec1] },
    put: async () => { throw new Error('unused'); },
    sections: sectionApi,
  }, day);

const waitTick = () => new Promise((resolve) => setTimeout(resolve, 10));
const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

describe('TodayStore sections and optimistic reorder', () => {
  it('loads sections from week response and reorders optimistically across loaded weeks', async () => {
    const putTaskOrder = vi.fn().mockResolvedValue({ sectionId: 's1', orderedIds: ['b', 'a'] });
    const store = makeStore({
      [day]: mkWeek(day, [mkTask('a', 'A'), mkTask('b', 'B')]),
      [nextWeek]: mkWeek(nextWeek, [mkTask('a', 'A'), mkTask('b', 'B')]),
    }, { postSection: vi.fn(), patchSection: vi.fn(), deleteSection: vi.fn(), putTaskOrder });
    store.show(day);
    store.watchWeeks([nextWeek]);
    await waitTick();
    expect(store.snapshot().sections).toEqual([sec1]);
    await store.reorderTasks('s1', ['b', 'a'], 'b');
    expect(putTaskOrder).toHaveBeenCalledWith('s1', ['b', 'a'], 'b');
    expect(store.snapshot().weeks[day]?.data?.days[0].tasks.map((t) => [t.id, t.sectionId, t.manualOrder]))
      .toEqual([['a', 's1', 1], ['b', 's1', 0]]);
    expect(store.snapshot().weeks[nextWeek]?.data?.days[0].tasks.map((t) => [t.id, t.sectionId, t.manualOrder]))
      .toEqual([['a', 's1', 1], ['b', 's1', 0]]);
  });

  it('rolls back loaded weeks and sets orderError when putTaskOrder fails', async () => {
    const putTaskOrder = vi.fn().mockRejectedValue(new Error('network'));
    const store = makeStore({ [day]: mkWeek(day, [mkTask('a', 'A'), mkTask('b', 'B')]) },
      { postSection: vi.fn(), patchSection: vi.fn(), deleteSection: vi.fn(), putTaskOrder });
    store.show(day);
    await waitTick();
    await store.reorderTasks('s1', ['b', 'a'], 'b');
    expect(store.snapshot().orderError).toBe('排序没保存，请重试。');
    expect(store.snapshot().weeks[day]?.data?.days[0].tasks.map((t) => [t.id, t.sectionId, t.manualOrder]))
      .toEqual([['a', null, null], ['b', null, null]]);
  });

  it('creates, renames, handles duplicate error, and deletes section resetting tasks to default', async () => {
    const api = {
      postSection: vi.fn().mockResolvedValueOnce(sec2).mockRejectedValueOnce(new TaskRequestError(409, 'duplicate_name')),
      patchSection: vi.fn().mockResolvedValue({ ...sec2, name: '睡前' }),
      deleteSection: vi.fn().mockResolvedValue({ deleted: true as const }),
      putTaskOrder: vi.fn(),
    };
    const store = makeStore({ [day]: mkWeek(day, [mkTask('a', 'A', { sectionId: 's1', manualOrder: 0 })]) }, api);
    store.show(day);
    await waitTick();
    expect(await store.createSection('晚练')).toEqual({ ok: true, section: sec2 });
    expect(store.snapshot().sections?.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(await store.createSection('晚练')).toMatchObject({ ok: false, code: 'duplicate_name', message: '已有同名分区。' });
    expect(await store.renameSection('s2', '睡前')).toEqual({ ok: true, section: { ...sec2, name: '睡前' } });
    expect(await store.deleteSection('s1')).toEqual({ ok: true });
    expect(store.snapshot().sections?.map((s) => s.id)).toEqual(['s2']);
    expect(store.snapshot().weeks[day]?.data?.days[0].tasks[0]).toMatchObject({ id: 'a', sectionId: null, manualOrder: null });
  });

  it('applies optimistic reorder synchronously and reverts consecutive failed moves (B4)', async () => {
    const d1 = deferred<{ sectionId: string | null; orderedIds: string[] }>();
    const d2 = deferred<{ sectionId: string | null; orderedIds: string[] }>();
    const putTaskOrder = vi.fn().mockReturnValueOnce(d1.promise).mockReturnValueOnce(d2.promise);
    const base = [mkTask('a', 'A', { manualOrder: 0 }), mkTask('b', 'B', { manualOrder: 1 }), mkTask('c', 'C', { manualOrder: 2 })];
    const store = makeStore({ [day]: mkWeek(day, base) }, { postSection: vi.fn(), patchSection: vi.fn(), deleteSection: vi.fn(), putTaskOrder });
    store.show(day); await waitTick();
    const p1 = store.reorderTasks('s1', ['a'], 'a');
    expect(store.snapshot().weeks[day]?.data?.days[0].tasks.find((t) => t.id === 'a')?.sectionId).toBe('s1');
    const p2 = store.reorderTasks(null, ['c', 'b'], 'c');
    d1.reject(new Error('fail1'));
    await p1;
    d2.reject(new Error('fail2'));
    await p2;
    expect(store.snapshot().orderError).toBe('排序没保存，请重试。');
    expect(store.snapshot().weeks[day]?.data?.days[0].tasks.map((t) => [t.id, t.sectionId, t.manualOrder]))
      .toEqual([['a', null, 0], ['b', null, 1], ['c', null, 2]]);
  });

  it('reverts only failed cross-section move and ignores stale GET sections (B4, N1)', async () => {
    const dGet = deferred<Week>(); const d1 = deferred<{ sectionId: string | null; orderedIds: string[] }>();
    const base = [mkTask('a', 'A', { manualOrder: 0 }), mkTask('b', 'B', { manualOrder: 1 }), mkTask('c', 'C', { manualOrder: 2 })];
    const putTaskOrder = vi.fn().mockReturnValueOnce(d1.promise).mockResolvedValueOnce({ sectionId: null, orderedIds: ['c', 'b'] });
    const store = createTodayStore({
      get: vi.fn().mockResolvedValueOnce(mkWeek(day, base)).mockReturnValueOnce(dGet.promise),
      put: async () => { throw new Error('unused'); },
      sections: { postSection: vi.fn().mockResolvedValue(sec2), patchSection: vi.fn(), deleteSection: vi.fn(), putTaskOrder },
    }, day);
    store.show(day); await waitTick(); store.refresh(); await store.createSection('晚练');
    dGet.resolve(mkWeek(day, base, [sec1])); await waitTick();
    expect(store.snapshot().sections?.map((s) => s.id)).toEqual(['s1', 's2']);
    const p1 = store.reorderTasks('s1', ['a'], 'a');
    const p2 = store.reorderTasks(null, ['c', 'b'], 'c');
    d1.reject(new Error('fail1')); await Promise.all([p1, p2]);
    expect(store.snapshot().orderError).toBe('排序没保存，请重试。');
    expect(store.snapshot().weeks[day]?.data?.days[0].tasks.map((t) => [t.id, t.sectionId, t.manualOrder]))
      .toEqual([['a', null, 0], ['b', null, 1], ['c', null, 0]]);
  });

  it('serializes putTaskOrder calls so Move 2 waits until Move 1 settles (B2)', async () => {
    const d1 = deferred<{ sectionId: string | null; orderedIds: string[] }>();
    const d2 = deferred<{ sectionId: string | null; orderedIds: string[] }>();
    const base = [mkTask('a', 'A', { manualOrder: 0 }), mkTask('b', 'B', { manualOrder: 1 })];
    const putTaskOrder = vi.fn().mockReturnValueOnce(d1.promise).mockReturnValueOnce(d2.promise);
    const store = makeStore({ [day]: mkWeek(day, base) }, { postSection: vi.fn(), patchSection: vi.fn(), deleteSection: vi.fn(), putTaskOrder });
    store.show(day); await waitTick();
    const p1 = store.reorderTasks(null, ['b', 'a'], 'b');
    const p2 = store.reorderTasks(null, ['a', 'b'], 'a');
    await waitTick();
    expect(putTaskOrder).toHaveBeenCalledTimes(1);
    d1.resolve({ sectionId: null, orderedIds: ['b', 'a'] });
    await p1;
    expect(putTaskOrder).toHaveBeenCalledTimes(2);
    d2.resolve({ sectionId: null, orderedIds: ['a', 'b'] });
    await p2;
    expect(store.snapshot().weeks[day]?.data?.days[0].tasks.map((t) => [t.id, t.manualOrder])).toEqual([['a', 0], ['b', 1]]);
  });

  it('ignores stale GET task layout started before a confirmed reorder (N1)', async () => {
    const dGet = deferred<Week>();
    const base = [mkTask('a', 'A', { manualOrder: 0 }), mkTask('b', 'B', { manualOrder: 1 })];
    const putTaskOrder = vi.fn().mockResolvedValue({ sectionId: 's1', orderedIds: ['b'] });
    const store = createTodayStore({
      get: vi.fn().mockResolvedValueOnce(mkWeek(day, base)).mockReturnValueOnce(dGet.promise),
      put: async () => { throw new Error('unused'); },
      sections: { postSection: vi.fn(), patchSection: vi.fn(), deleteSection: vi.fn(), putTaskOrder },
    }, day);
    store.show(day); await waitTick(); store.refresh();
    await store.reorderTasks('s1', ['b'], 'b');
    dGet.resolve(mkWeek(day, base)); await waitTick();
    expect(store.snapshot().weeks[day]?.data?.days[0].tasks.find((t) => t.id === 'b')).toMatchObject({ sectionId: 's1', manualOrder: 0 });
  });
});

describe('form sectionId support', () => {
  it('binds defaultSectionId, tracks dirtiness, and includes sectionId on POST/PATCH only when needed', () => {
    const draft = formFor(day, undefined, 's1');
    expect(draft.sectionId).toBe('s1');
    expect(isFormDirty(draft, day, undefined, 's1')).toBe(false);
    expect(isFormDirty({ ...draft, sectionId: 's2' }, day, undefined, 's1')).toBe(true);
    expect(buildRequest({ ...draft, title: '读课文' }, day)).toMatchObject({ request: { method: 'POST', payload: { sectionId: 's1' } } });
    expect(buildRequest({ ...draft, title: '读课文', sectionId: null }, day, undefined, ['sectionId'])).toMatchObject({
      request: { method: 'POST', payload: { sectionId: null } },
    });
    const existing = mkTask('a', '读课文', { sectionId: 's1' });
    expect(buildRequest(formFor(day, existing), day, existing)).toEqual({});
    expect(buildRequest({ ...formFor(day, existing), sectionId: 's2' }, day, existing)).toEqual({
      request: { method: 'PATCH', url: '/api/tasks/a', payload: { day, scope: 'day', sectionId: 's2' } },
    });
    expect(buildRequest({ ...formFor(day, existing), sectionId: null }, day, existing)).toEqual({
      request: { method: 'PATCH', url: '/api/tasks/a', payload: { day, scope: 'day', sectionId: null } },
    });
  });
});
