import { expect, it, vi } from 'vitest';
import { createTodayStore } from './store';
const D = '2026-12-28';
const task = { id: 'a', title: 'x', subject: 'math', detail: '', repeat: 'none', weekdays: [], startDay: D, endDay: null, done: false, minutes: null, difficulty: null, note: '', photos: [] } as any;
const week = () => ({ days: [{ day: D, tasks: [task] }] }) as any;
it('a timer that saves the note after her tap must not cancel the tap', { meta: { guards: ['R391.39'] } }, async () => {
  vi.useFakeTimers();
  const store = createTodayStore({ get: async () => week(), put: async (_i: any, _d: any, p: any) => ({ ...task, ...p }) } as any, D);
  store.show(D); await vi.advanceTimersByTimeAsync(5);
  store.actions(D, task).type('note', '好');
  const tapped = store.checkToken();
  await vi.advanceTimersByTimeAsync(700);
  expect(store.checkToken()).toBe(tapped);
});
it('an answer that starts the next save must not cancel the tap', { meta: { guards: ['R391.40'] } }, async () => {
  vi.useFakeTimers(); let answer: any;
  const store = createTodayStore({ get: async () => week(), put: (_i: any, _d: any, p: any) => new Promise((r) => { answer = () => r({ ...task, ...p }); }) } as any, D);
  store.show(D); await vi.advanceTimersByTimeAsync(5);
  store.actions(D, task).set({ done: true }); store.actions(D, task).set({ difficulty: 'easy' });
  const tapped = store.checkToken();
  answer(); await vi.advanceTimersByTimeAsync(5);
  expect(store.checkToken()).toBe(tapped);
});
