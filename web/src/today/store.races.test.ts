import { expect, it, vi } from 'vitest';
import { createTodayStore } from './store';
import { task, day, deferred } from './fixtures.test-helper';
import { TaskRequestError, type Task, type Week } from './api';

const week = (tasks: Task[]): Week => ({ days: [{ day, tasks }] });

it('does not resurrect a deleted task from a delayed PUT after a newer GET', { meta: { guards: ['R393.4'] } }, async () => {
  const { promise, resolve } = deferred<Task>();
  const get = vi.fn().mockResolvedValueOnce(week([task])).mockResolvedValue(week([]));
  const store = createTodayStore({ get, put: () => promise }, day);
  store.show(day);
  await Promise.resolve();
  store.actions(day, task).set({ done: true });
  store.leave();
  store.show(day);
  await Promise.resolve();
  expect(store.snapshot().weeks[day]?.data).toEqual(week([]));
  resolve({ ...task, done: true });
  await Promise.resolve();
  expect(store.snapshot().weeks[day]?.data).toEqual(week([]));
  await Promise.resolve();
  expect(get).toHaveBeenCalledTimes(3);
});

it('preserves newer task metadata and untouched fields when an overlapping PUT answers', { meta: { guards: ['R393.5'] } }, async () => {
  const { promise, resolve } = deferred<Task>();
  const newer = { ...task, title: '读课文', minutes: 30 };
  const get = vi.fn().mockResolvedValueOnce(week([task])).mockResolvedValue(week([newer]));
  const store = createTodayStore({ get, put: () => promise }, day);
  store.show(day);
  await Promise.resolve();
  store.actions(day, task).set({ done: true });
  store.show(day);
  await Promise.resolve();
  resolve({ ...task, done: true });
  await Promise.resolve();
  expect(store.snapshot().weeks[day]?.data).toEqual(week([{ ...newer, done: true }]));
  expect(get).toHaveBeenCalledTimes(3);
});

const composingMinutes = () => {
  const put = vi.fn().mockResolvedValue({ ...task, minutes: 20 });
  const store = createTodayStore({ get: async () => week([task]), put }, day);
  store.show(day);
  const row = store.actions(day, task);
  row.compose('minutes');
  row.type('minutes', '2', true);
  row.set({ minutes: 20 });
  expect(put).not.toHaveBeenCalled();
  return { store, put, row };
};

it('flushes a minutes preset if the editor detaches during composition', { meta: { guards: ['R384.1'] } }, () => {
  const { store, put } = composingMinutes();
  store.leave();
  expect(put).toHaveBeenCalledWith(task.id, day, { minutes: 20 });
});

it('uses the chosen minutes preset when the superseded composition ends', { meta: { guards: ['R384.2'] } }, () => {
  const { row, put } = composingMinutes();
  row.type('minutes', '2', true);
  row.type('minutes', '2');
  expect(put).toHaveBeenCalledWith(task.id, day, { minutes: 20 });
});

it('clears a missing-task notice on day change and when leaving', { meta: { guards: ['R385.2'] } }, async () => {
  const get = vi.fn().mockResolvedValue(week([]));
  const put = vi.fn().mockRejectedValue(new TaskRequestError(409));
  const store = createTodayStore({ get, put }, day);
  store.show(day);
  const reject = async () => {
    store.actions(day, { ...task, id: String(put.mock.calls.length) }).set({ done: true });
    await Promise.resolve();
    expect(store.snapshot().goneNotice).toBe(day);
  };
  await reject();
  store.select('2026-12-29');
  expect(store.snapshot().goneNotice).toBeUndefined();
  store.select(day);
  await reject();
  store.leave();
  expect(store.snapshot().goneNotice).toBeUndefined();
});

it('keeps newer text across reversed suspension answers and reconciles overlapping fields', { meta: { guards: ['R385.4'] } }, async () => {
  const old = deferred<Task>();
  const recent = deferred<Task>();
  const put = vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(recent.promise)
    .mockResolvedValue({ ...task, note: '新的' });
  const store = createTodayStore({ get: async () => week([task]), put }, day);
  const row = store.actions(day, task);
  row.type('note', '旧的');
  row.flush('note');
  row.type('note', '新的');
  store.suspend();
  recent.resolve({ ...task, note: '新的' });
  await Promise.resolve();
  old.resolve({ ...task, note: '旧的' });
  await Promise.resolve();
  expect(Object.values(store.snapshot().entries)[0]?.pending.note).toBe('新的');
  expect(put.mock.calls.map(([, , patch]) => patch)).toEqual([{ note: '旧的' }, { note: '新的' }, { note: '新的' }]);
});

it('records lost values when a 404 or 409 arrives while hidden and shows them the next day',
  { meta: { guards: ['R387.16'] } }, async () => {
    const answer = deferred<Task>();
    const store = createTodayStore({ get: async () => week([]), put: () => answer.promise }, day);
    store.show(day);
    store.actions(day, task).set({ done: true, minutes: 20 });
    store.suspend();
    expect(store.snapshot().visible).toBe(false);
    answer.reject(new TaskRequestError(409));
    await Promise.resolve();
    expect(store.snapshot().goneNotice).toBeUndefined();
    expect(store.snapshot().goneRecords).toMatchObject([{
      day, title: task.title, lost: ['做完了', '20 分钟'],
    }]);
    store.show('2026-12-29');
    expect(store.snapshot().day).toBe('2026-12-29');
    expect(store.snapshot().goneRecords).toMatchObject([{
      day, title: task.title, lost: ['做完了', '20 分钟'],
    }]);
  });

it('keeps a same-day gone notice across hide and resume until the day actually changes', async () => {
  const store = createTodayStore({ get: async () => week([]), put: async () => { throw new TaskRequestError(404); } }, day);
  store.show(day);
  store.actions(day, task).set({ done: true });
  await Promise.resolve();
  expect(store.snapshot().goneNotice).toBe(day);
  store.suspend();
  expect(store.snapshot().goneNotice).toBe(day);
  store.show(day);
  expect(store.snapshot().goneNotice).toBe(day);
});
