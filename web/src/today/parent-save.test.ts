import { expect, it, vi } from 'vitest';
import { TaskRequestError, type Task } from './api';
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
