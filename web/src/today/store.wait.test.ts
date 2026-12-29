import { expect, it, vi } from 'vitest';
import { TaskRequestError, type Task } from './api';
import { day, deferred, task } from './fixtures.test-helper';
import { buildRequest, formFor } from './form';
import { persistForm } from './parent-save';
import { submitParentSave, type ParentFeedback, type ParentSaveAccess } from './parent-submit';
import { createTodayStore } from './store';

type Store = ReturnType<typeof createTodayStore>;
type DeferredTask = ReturnType<typeof deferred<Task>>;

const makeTask = (id: string): Task => ({ ...task, id, title: `任务 ${id}` });
const patchFor = (item: Task) => buildRequest({ ...formFor(day, item), title: `${item.title} 新`, scope: 'onward' }, day, item).request!;
const resolveDone = (puts: Map<string, DeferredTask>, item: Task) => puts.get(item.id)!.resolve({ ...item, done: true });

const setup = async (ids: readonly string[]) => {
  const items = ids.map(makeTask);
  const puts = new Map<string, DeferredTask>(ids.map((id) => [id, deferred<Task>()]));
  const put = vi.fn((id: string) => {
    const slot = puts.get(id) ?? deferred<Task>();
    puts.set(id, slot);
    return slot.promise;
  });
  const store = createTodayStore({ get: async () => ({ days: [{ day, tasks: items }] }), put }, day);
  store.show(day);
  await Promise.resolve();
  return { store, items, puts, put };
};

const trackPublishes = (store: Store, puts: Map<string, DeferredTask>, items: readonly Task[], limit = 40) => {
  let count = 0;
  let error: Error | undefined;
  const overflow = deferred<never>();
  overflow.promise.catch(() => undefined);
  const stop = store.subscribe(() => {
    count += 1;
    if (count < limit) return;
    error ??= new Error(`publish limit exceeded: ${count}`);
    overflow.reject(error);
    throw error;
  });
  const race = <T,>(promise: Promise<T>) => Promise.race([promise, overflow.promise]);
  const wait = (ms = 20) => race(new Promise<void>((resolve) => { setTimeout(resolve, ms); }));
  const watch = <T,>(promise: Promise<T>) => { promise.catch(() => undefined); return promise; };
  const cleanup = () => { stop(); items.forEach((item) => puts.get(item.id)?.resolve({ ...item, done: true })); };
  return { count: () => count, reset: () => { count = 0; }, race, wait, watch, cleanup };
};

const startWaits = (store: Store, items: readonly Task[], tracker: ReturnType<typeof trackPublishes>) => {
  const sends = items.map(() => vi.fn(async () => undefined));
  const jobs = items.map((item, i) => tracker.watch(persistForm(store.waitForTask, sends[i], patchFor(item), item.id)));
  return { sends, jobs };
};

const makeAccess = (store: Store) => {
  const feedback: ParentFeedback[] = [];
  const access: ParentSaveAccess = {
    running: { current: false },
    revision: { current: 0 },
    mounted: { current: true },
    setBusy: () => undefined,
    setFeedback: (next) => { feedback.push(next); },
    close: () => undefined,
    store,
  };
  return { access, feedback };
};

const runChecked = async (
  ids: readonly string[], body: (ctx: Awaited<ReturnType<typeof setup>>, tracker: ReturnType<typeof trackPublishes>) => Promise<void>,
) => {
  const ctx = await setup(ids);
  const tracker = trackPublishes(ctx.store, ctx.puts, ctx.items);
  try { await body(ctx, tracker); }
  finally { tracker.cleanup(); }
};

it('waits for 2 slow tasks without extra publishes and lets parent edits proceed', { meta: { guards: ['R387.13'] } }, async () => {
  await runChecked(['t1', 't2'], async ({ store, items, puts }, tracker) => {
    items.forEach((item) => store.actions(day, item).set({ done: true }));
    tracker.reset();
    const { sends, jobs } = startWaits(store, items, tracker);
    await tracker.wait();
    expect(tracker.count()).toBe(0);
    sends.forEach((send) => expect(send).not.toHaveBeenCalled());
    resolveDone(puts, items[0]);
    await expect(tracker.race(jobs[0])).resolves.toBe('saved');
    expect(sends[1]).not.toHaveBeenCalled();
    resolveDone(puts, items[1]);
    await expect(tracker.race(jobs[1])).resolves.toBe('saved');
    sends.forEach((send) => expect(send).toHaveBeenCalledTimes(1));
    expect(tracker.count()).toBe(2);
  });
});

it('handles 2 waits alongside a new entry on a third task', async () => {
  await runChecked(['t1', 't2', 'third'], async ({ store, items, puts }, tracker) => {
    const waiting = items.slice(0, 2);
    waiting.forEach((item) => store.actions(day, item).set({ done: true }));
    tracker.reset();
    const { sends, jobs } = startWaits(store, waiting, tracker);
    await tracker.wait();
    store.actions(day, items[2]).set({ done: true });
    await tracker.wait();
    expect(tracker.count()).toBe(1);
    items.forEach((item) => resolveDone(puts, item));
    await expect(tracker.race(Promise.all(jobs))).resolves.toEqual(['saved', 'saved']);
    sends.forEach((send) => expect(send).toHaveBeenCalledTimes(1));
    expect(tracker.count()).toBe(4);
  });
});

it('handles 5 concurrent waits with slow answers, one failure, and a new entry on another task', async () => {
  await runChecked(['t1', 't2', 't3', 't4', 't5', 'extra'], async ({ store, items, puts }, tracker) => {
    const waiting = items.slice(0, 5);
    waiting.forEach((item) => store.actions(day, item).set({ done: true }));
    tracker.reset();
    const { sends, jobs } = startWaits(store, waiting, tracker);
    await tracker.wait();
    expect(tracker.count()).toBe(0);
    store.actions(day, items[5]).set({ done: true });
    puts.get('t3')!.reject(new TaskRequestError(500));
    await expect(tracker.race(jobs[2])).resolves.toBe('blocked');
    expect(sends[2]).not.toHaveBeenCalled();
    [0, 1, 3, 4, 5].forEach((i) => resolveDone(puts, items[i]));
    await expect(tracker.race(Promise.all(jobs))).resolves.toEqual(['saved', 'saved', 'blocked', 'saved', 'saved']);
    [0, 1, 3, 4].forEach((i) => expect(sends[i]).toHaveBeenCalledTimes(1));
    expect(tracker.count()).toBeLessThan(15);
  });
});

it('sends text still being typed before parent edit and never loops with another wait', async () => {
  await runChecked(['t1', 't2'], async ({ store, items, puts, put }, tracker) => {
    store.actions(day, items[0]).type('note', '还在打字');
    store.actions(day, items[1]).set({ done: true });
    tracker.reset();
    const { sends, jobs } = startWaits(store, items, tracker);
    await tracker.wait();
    expect(put).toHaveBeenCalledWith('t1', day, { note: '还在打字' });
    sends.forEach((send) => expect(send).not.toHaveBeenCalled());
    expect(tracker.count()).toBeLessThan(10);
    puts.get('t1')!.resolve({ ...items[0], note: '还在打字' });
    resolveDone(puts, items[1]);
    await expect(tracker.race(Promise.all(jobs))).resolves.toEqual(['saved', 'saved']);
    sends.forEach((send) => expect(send).toHaveBeenCalledTimes(1));
  });
});

it('blocks concurrent parent edits when text cannot be sent or a save fails', async () => {
  await runChecked(['t1', 't2'], async ({ store, items, puts }, tracker) => {
    store.actions(day, items[0]).compose('note');
    store.actions(day, items[0]).type('note', 'pin', true);
    store.actions(day, items[1]).set({ done: true });
    tracker.reset();
    const accesses = [makeAccess(store), makeAccess(store)];
    const send = vi.fn(async () => ({ id: 'never' }));
    const jobFor = (item: Task) => ({ key: item.id, day, request: patchFor(item), deleting: false, draft: formFor(day, item), task: item });
    const jobs = items.map((item, i) => tracker.watch(submitParentSave(accesses[i].access, jobFor(item), send)));
    puts.get('t2')!.reject(new TaskRequestError(500));
    await tracker.race(Promise.all(jobs));
    accesses.forEach(({ feedback }) => expect(feedback.at(-1)).toEqual({ text: '先把没保存的内容保存好。', error: true }));
    expect(send).not.toHaveBeenCalled();
    expect(tracker.count()).toBeLessThan(10);
  });
});

const makeUploadContext = async (ids: readonly string[]) => {
  const items = ids.map(makeTask);
  const uploads = new Map(items.map((item) => [item.id, deferred<{ photos: { name: string; url: string }[] }>()]));
  const store = createTodayStore({
    get: async () => ({ days: [{ day, tasks: items }] }),
    put: async (_id, _day, patch) => ({ ...items[0], ...patch }),
    postPhoto: (id) => uploads.get(id)!.promise,
    shrink: async () => ({ base64: 'AAA=', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,AAA=' }),
  }, day);
  store.show(day);
  await Promise.resolve();
  return { items, uploads, store, tracker: trackPublishes(store, new Map(), items) };
};

it('ends multiple waits with uploads in flight without looping', { meta: { guards: ['R391.15'] } }, async () => {
  const { items, uploads, store, tracker } = await makeUploadContext(['u1', 'u2', 'u3']);
  try {
    const picks = items.map((item) => store.photoActions(day, item).pick(new File(['x'], `${item.id}.png`)));
    await tracker.wait();
    const { sends, jobs } = startWaits(store, items, tracker);
    await tracker.wait();
    uploads.get('u1')!.resolve({ photos: [{ name: 'u1.jpg', url: '/api/photos/u1.jpg' }] });
    uploads.get('u2')!.reject(new TaskRequestError(500));
    uploads.get('u3')!.resolve({ photos: [{ name: 'u3.jpg', url: '/api/photos/u3.jpg' }] });
    await tracker.race(Promise.all(picks));
    await expect(tracker.race(Promise.all(jobs))).resolves.toEqual(['saved', 'blocked', 'saved']);
    expect([sends[0].mock.calls.length, sends[1].mock.calls.length, sends[2].mock.calls.length]).toEqual([1, 0, 1]);
    expect(tracker.count()).toBeLessThan(20);
  } finally { tracker.cleanup(); }
});
