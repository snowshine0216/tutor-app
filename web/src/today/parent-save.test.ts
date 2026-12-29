import { expect, it, vi } from 'vitest';
import { TaskRequestError, type Task, type Week } from './api';
import { day, deferred, task } from './fixtures.test-helper';
import { buildRequest, formFor } from './form';
import { persistForm } from './parent-save';
import { createTodayStore } from './store';

const request = () => buildRequest({ ...formFor(day, task), title: '新任务', scope: 'onward' }, day, task).request!;

const setup = () => {
  const put = deferred<Task>();
  const send = vi.fn(async () => undefined);
  const store = createTodayStore({ get: async () => ({ days: [] }), put: () => put.promise }, day);
  store.actions(day, task).type('note', '先记下来');
  const saving = persistForm(store.waitForTask, send, request(), task.id);
  return { put, send, saving };
};

it('waits for the pending note before sending its PATCH', async () => {
  const { put, send, saving } = setup();
  expect(send).not.toHaveBeenCalled();
  put.resolve({ ...task, note: '先记下来' });
  await expect(saving).resolves.toBe('saved');
  expect(send).toHaveBeenCalledWith(request());
});

it('does not send a PATCH if saving the note fails', async () => {
  const { put, send, saving } = setup();
  put.reject(new TaskRequestError(500));
  await expect(saving).resolves.toBe('blocked');
  expect(send).not.toHaveBeenCalled();
});

it('locks the old task across days until a parent mutation settles', { meta: { guards: ['R386.1'] } }, () => {
  const put = vi.fn(async (_id: string, _day: string) => task);
  const store = createTodayStore({ get: async () => ({ days: [] }), put }, day);
  const next = '2026-12-29';
  const release = store.lockTask(task.id);
  expect(release).toBeDefined();
  expect(store.lockTask(task.id)).toBeUndefined();
  const row = store.actions(next, task);
  row.set({ done: true });
  row.type('note', '改到旧任务的字');
  row.flush();
  expect(put).not.toHaveBeenCalled();
  store.actions(next, { ...task, id: 'another' }).set({ done: true });
  expect(put).toHaveBeenCalledExactlyOnceWith('another', next, { done: true });
  release?.();
  row.set({ done: true });
  expect(put).toHaveBeenLastCalledWith(task.id, next, { done: true });
});

it('drops cached tasks while reloading after a parent mutation', { meta: { guards: ['R386.2'] } }, async () => {
  const later = deferred<Week>();
  const get = vi.fn().mockResolvedValueOnce({ days: [{ day, tasks: [task] }] }).mockReturnValueOnce(later.promise);
  const store = createTodayStore({ get, put: async () => task }, day);
  store.show(day);
  await Promise.resolve();
  expect(store.snapshot().weeks[day]?.data).toBeDefined();
  store.refresh({ id: task.id, day, scope: 'day' });
  expect(store.snapshot().weeks[day]).toMatchObject({ load: 'loading', data: { days: [{ day, tasks: [] }] } });
  later.resolve({ days: [{ day, tasks: [{ ...task, id: 'new' }] }] });
  await Promise.resolve();
  expect(store.snapshot().weeks[day]?.data?.days[0]?.tasks[0]?.id).toBe('new');
});

it('blocks the parent PATCH if a pending completion save returns 409', { meta: { guards: ['R386.3'] } }, async () => {
  const put = deferred<Task>();
  const send = vi.fn();
  const store = createTodayStore({ get: async () => ({ days: [] }), put: () => put.promise }, day);
  store.actions(day, task).set({ done: true });
  const saving = persistForm(store.waitForTask, send, request(), task.id);
  put.reject(new TaskRequestError(409));
  await expect(saving).resolves.toBe('blocked');
  expect(send).not.toHaveBeenCalled();
});

it('keeps other cards and earlier occurrences mounted during a parent refresh', { meta: { guards: ['R386.4'] } }, async () => {
  const next = '2026-12-29';
  const sibling = { ...task, id: 'another' };
  const data = { days: [{ day, tasks: [task] }, { day: next, tasks: [task, sibling] }] };
  const get = vi.fn().mockResolvedValueOnce(data).mockReturnValueOnce(deferred<Week>().promise);
  const store = createTodayStore({ get, put: async () => task }, day);
  store.show(day);
  await Promise.resolve();
  store.actions(next, sibling).compose('minutes');
  store.actions(next, sibling).type('minutes', '2', true);
  store.refresh({ id: task.id, day: next, scope: 'onward' });
  expect(store.snapshot().weeks[day]?.data?.days).toEqual([
    { day, tasks: [task] }, { day: next, tasks: [sibling] },
  ]);
  expect(Object.values(store.snapshot().entries)[0]?.rawMinutes).toBe('2');
});
