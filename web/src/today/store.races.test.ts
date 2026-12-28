import { expect, it, vi } from 'vitest';
import { createTodayStore } from './store';
import { task, day, deferred } from './fixtures.test-helper';
import type { Task, Week } from './api';

const week = (tasks: Task[]): Week => ({ days: [{ day, tasks }] });

it('does not resurrect a deleted task from a delayed PUT after a newer GET', { meta: { guards: ['R383.4'] } }, async () => {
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

it('preserves newer task metadata and untouched fields when an overlapping PUT answers', { meta: { guards: ['R383.5'] } }, async () => {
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
