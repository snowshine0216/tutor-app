import { afterEach, expect, it, vi } from 'vitest';
import { createTodayStore } from './store';
import { TaskRequestError, type Patch, type Task, type Week } from './api';
import { day, deferred, task } from './fixtures.test-helper';

const next = '2026-12-29';
const week = (entry: Task = task, date = day): Week => ({ days: [{ day: date, tasks: [entry] }] });

const setup = () => {
  vi.useFakeTimers();
  const get = vi.fn<(from: string, to: string) => Promise<Week>>().mockResolvedValue(week());
  const put = vi.fn<(id: string, day: string, patch: Patch) => Promise<Task>>()
    .mockImplementation(async (_id, _day, patch) => ({ ...task, ...patch }));
  const store = createTodayStore({ get, put }, day);
  return { store, get, put };
};

afterEach(() => { vi.useRealTimers(); });

it('debounces each typed field for 600 ms and flushes immediately after composition if leaving', async () => {
  const { store, put } = setup();
  const row = store.actions(day, task);
  row.type('note', '第一句');
  await vi.advanceTimersByTimeAsync(599);
  row.type('note', '第二句');
  await vi.advanceTimersByTimeAsync(599);
  expect(put).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(put).toHaveBeenCalledWith(task.id, day, { note: '第二句' });
  row.compose('note');
  row.type('note', 'ni', true);
  store.flushAll();
  await vi.advanceTimersByTimeAsync(600);
  expect(put).toHaveBeenCalledTimes(1);
  row.type('note', '你');
  expect(put).toHaveBeenLastCalledWith(task.id, day, { note: '你' });
});

it('discards an unsent minutes edit replaced by invalid text and retains the invalid input', async () => {
  const { store, put } = setup();
  const row = store.actions(day, task);
  row.type('minutes', '20');
  row.type('minutes', '2x');
  store.flushAll();
  await vi.advanceTimersByTimeAsync(600);
  expect(put).not.toHaveBeenCalled();
  expect(Object.values(store.snapshot().entries)[0]?.rawMinutes).toBe('2x');
  row.type('minutes', '');
  row.flush('minutes');
  expect(put).toHaveBeenCalledWith(task.id, day, { minutes: null });
});

it('rejects late week data and keeps the old date while a save waits', async () => {
  const { store, get, put } = setup();
  const old = deferred<Week>();
  const acrossSave = deferred<Week>();
  const saving = deferred<Task>();
  get.mockReturnValueOnce(old.promise).mockReturnValueOnce(acrossSave.promise).mockResolvedValue(week({ ...task, done: true }));
  put.mockReturnValueOnce(saving.promise);
  store.show(day);
  store.actions(day, task).set({ done: true });
  store.show(next);
  expect(store.snapshot()).toMatchObject({ today: next, day });
  saving.resolve({ ...task, done: true });
  old.resolve(week());
  acrossSave.resolve(week());
  await vi.advanceTimersByTimeAsync(0);
  expect(get).toHaveBeenCalledTimes(3);
  expect(store.snapshot().weeks[day]?.data).toEqual(week({ ...task, done: true }));
});

it('follows the device date again when today was selected and no save is waiting', () => {
  const { store, get } = setup();
  store.show(day);
  store.show(next);
  expect(store.snapshot().day).toBe(next);
  expect(get).toHaveBeenCalledTimes(2);
});

it('records failures after leaving and retries on return without losing the draft', async () => {
  const { store, put } = setup();
  const save = deferred<Task>();
  put.mockReturnValueOnce(save.promise);
  store.show(day);
  store.actions(day, task).type('note', '留着');
  store.leave();
  save.reject(new TaskRequestError(400));
  await vi.advanceTimersByTimeAsync(0);
  store.show(day);
  const entry = Object.values(store.snapshot().entries)[0];
  expect(entry).toMatchObject({ status: 'failed', pending: { note: '留着' } });
  store.actions(day, task).retry();
  expect(put).toHaveBeenLastCalledWith(task.id, day, { note: '留着' });
});

it('drops a ready minutes patch when newer invalid text replaces it before it can send', async () => {
  const { store, put } = setup();
  const saving = deferred<Task>();
  put.mockReturnValueOnce(saving.promise);
  const row = store.actions(day, task);
  row.set({ done: true });
  row.type('minutes', '10');
  row.flush('minutes');
  row.type('minutes', '10x');
  saving.resolve({ ...task, done: true });
  await vi.advanceTimersByTimeAsync(600);
  expect(put).toHaveBeenCalledTimes(1);
  expect(Object.values(store.snapshot().entries)[0]?.rawMinutes).toBe('10x');
});

it('ignores an inactive week response and flushes the note before selecting another day', async () => {
  const { store, get, put } = setup();
  const previousWeek = '2026-12-21';
  const late = deferred<Week>();
  get.mockResolvedValueOnce(week()).mockReturnValueOnce(late.promise);
  store.show(day);
  store.select(previousWeek);
  store.actions(previousWeek, task).type('note', '另一天');
  store.select(day);
  expect(put).toHaveBeenCalledWith(task.id, previousWeek, { note: '另一天' });
  late.resolve(week(task, previousWeek));
  await vi.advanceTimersByTimeAsync(0);
  expect(store.snapshot().weeks[previousWeek]?.data).toBeUndefined();
});

it('keeps a successful undo on an off-rule day until the next week load', async () => {
  const { store, get, put } = setup();
  const outside = { ...task, startDay: next, done: true };
  get.mockResolvedValueOnce(week(outside)).mockResolvedValue({ days: [{ day, tasks: [] }] });
  put.mockResolvedValueOnce({ ...outside, done: false });
  store.show(day);
  await vi.advanceTimersByTimeAsync(0);
  store.actions(day, outside).set({ done: false });
  await vi.advanceTimersByTimeAsync(0);
  expect(get).toHaveBeenCalledTimes(1);
  expect(store.snapshot().weeks[day]?.data).toEqual(week({ ...outside, done: false }));
  store.show(day);
  await vi.advanceTimersByTimeAsync(0);
  expect(store.snapshot().weeks[day]?.data?.days[0]?.tasks).toEqual([]);
});

it('restores saving when a fresh week contains the task with a retained deleted note', { meta: { guards: ['R393.2'] } }, async () => {
  const { store, put } = setup();
  put.mockRejectedValueOnce(new TaskRequestError(409));
  store.show(day);
  await vi.advanceTimersByTimeAsync(0);
  const row = store.actions(day, task);
  row.type('note', '留着');
  row.flush('note');
  await vi.advanceTimersByTimeAsync(0);
  expect(Object.values(store.snapshot().entries)[0]).toMatchObject({ status: 'gone-note' });
  store.show(day);
  await vi.advanceTimersByTimeAsync(0);
  expect(Object.values(store.snapshot().entries)[0]).toMatchObject({ status: 'failed', pending: { note: '留着' } });
  expect(put).toHaveBeenCalledTimes(1);
  row.retry();
  expect(put).toHaveBeenCalledTimes(2);
});

it('keeps interrupted IME text unsent without blocking other saves after returning', { meta: { guards: ['R393.3'] } }, async () => {
  const { store, put } = setup();
  store.show(day);
  const row = store.actions(day, task);
  row.compose('note');
  row.type('note', 'ni', true);
  store.leave();
  store.show(next);
  expect(store.snapshot().day).toBe(day);
  row.set({ done: true });
  expect(put).toHaveBeenCalledWith(task.id, day, { done: true });
  await vi.advanceTimersByTimeAsync(0);
  expect(Object.values(store.snapshot().entries)[0]).toMatchObject({ pending: { note: 'ni' } });
  expect(put).toHaveBeenCalledTimes(1);
  row.type('note', '你');
  row.flush('note');
  expect(put).toHaveBeenLastCalledWith(task.id, day, { note: '你' });
});

it('sends waiting fields on suspension while a save runs', { meta: { guards: ['R385.1'] } }, async () => {
  const { store, put } = setup();
  const old = deferred<Task>();
  const newer = deferred<Task>();
  put.mockReturnValueOnce(old.promise).mockReturnValueOnce(newer.promise);
  const row = store.actions(day, task);
  row.set({ done: true });
  row.type('note', '新的');
  store.suspend();
  store.suspend();
  expect(put.mock.calls.map(([, , patch]) => patch)).toEqual([{ done: true }, { note: '新的' }]);
  newer.resolve({ ...task, done: true, note: '新的' });
  old.resolve({ ...task, done: true });
  await vi.advanceTimersByTimeAsync(0);
  expect(Object.values(store.snapshot().entries)[0]).toMatchObject({ base: { note: '新的' }, pending: {}, status: 'saved' });
});
