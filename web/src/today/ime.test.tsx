import { afterEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Patch, Task, Week } from './api';
import { day, deferred, task } from './fixtures.test-helper';
import { createTodayStore } from './store';
import { TaskCard } from './TaskCard';
import { UnsavedNotice } from './UnsavedNotice';
import { unsavedItems } from './unsaved';
import { dayTasks, saveMessage } from './view';
import { taskKey } from './writes';

const next = '2026-12-29';
const noop = () => undefined;
const cardActions = { toggle: noop, set: noop, type: noop, compose: noop, flush: noop, close: noop, retry: noop };
const noticeHandlers = {
  openParent: noop, dismissParent: noop, dismissGone: noop, dismissGoneNote: noop,
  retryEntry: noop, viewEntry: noop, retryPhoto: noop, dismissPhoto: noop, openDisabled: false,
};
const week = (item: Task = task): Week => ({ days: [{ day, tasks: [item] }] });

const setup = () => {
  vi.useFakeTimers();
  const get = vi.fn<(from: string, to: string) => Promise<Week>>().mockResolvedValue(week());
  const put = vi.fn<(id: string, day: string, patch: Patch) => Promise<Task>>()
    .mockImplementation(async (_id, _day, patch) => ({ ...task, ...patch }));
  const store = createTodayStore({ get, put }, day);
  store.show(day);
  return { store, get, put };
};

afterEach(() => { vi.useRealTimers(); });

const typeChosenPhrase = async (row: ReturnType<ReturnType<typeof setup>['store']['actions']>) => {
  const state = { text: '' };
  for (const word of ['今天', '我和', '妈妈', '去公园']) {
    row.compose('note');
    row.type('note', state.text + 'pin', true);
    await vi.advanceTimersByTimeAsync(150);
    state.text += word;
    row.type('note', state.text);
    await vi.advanceTimersByTimeAsync(150);
  }
  return state.text;
};

it('saves chosen Chinese text while the next syllable stays open and never sends the open syllable',
  { meta: { guards: ['R387.14'] } }, async () => {
    const { store, put } = setup();
    const row = store.actions(day, task);
    const chosen = await typeChosenPhrase(row);
    row.compose('note');
    row.type('note', chosen + 'ta', true);
    await vi.advanceTimersByTimeAsync(450);
    expect(put).toHaveBeenCalledExactlyOnceWith(task.id, day, { note: chosen });
    const entry = store.snapshot().entries[taskKey(day, task.id)];
    expect(saveMessage(entry)).toBe('');
    expect(dayTasks(store.snapshot(), day)[0]?.note).toBe(chosen + 'ta');
  });

it('flushes chosen Chinese text immediately when hidden, left or changing day without sending the open syllable', async () => {
  for (const leave of ['suspend', 'leave', 'select'] as const) {
    const { store, put } = setup();
    const row = store.actions(day, task);
    row.type('note', '今天');
    row.compose('note');
    row.type('note', '今天wo', true);
    if (leave === 'suspend') store.suspend();
    else if (leave === 'leave') store.leave();
    else store.select(next);
    expect(put).toHaveBeenCalledExactlyOnceWith(task.id, day, { note: '今天' });
    await vi.advanceTimersByTimeAsync(0);
    expect(dayTasks(store.snapshot(), day)[0]?.note).toBe('今天wo');
  }
});

it('keeps the box text when an earlier save answer arrives during composition', async () => {
  const answer = deferred<Task>();
  const { store, put } = setup();
  put.mockReturnValueOnce(answer.promise);
  const row = store.actions(day, task);
  row.type('note', '今天');
  await vi.advanceTimersByTimeAsync(600);
  row.compose('note');
  row.type('note', '今天wo', true);
  answer.resolve({ ...task, note: '今天' });
  await vi.advanceTimersByTimeAsync(0);
  const entry = store.snapshot().entries[taskKey(day, task.id)];
  expect(dayTasks(store.snapshot(), day)[0]?.note).toBe('今天wo');
  expect(saveMessage(entry)).toBe('');
});

const expectDraftRetryUi = (entry: ReturnType<ReturnType<typeof setup>['store']['snapshot']>['entries'][string], store: ReturnType<typeof setup>['store']) => {
  expect(saveMessage(entry)).toBe('没保存。');
  const cardHtml = renderToStaticMarkup(<TaskCard task={{ ...task, note: '今天我很高兴yin wei' }} entry={entry} actions={cardActions} open />);
  expect(cardHtml).toContain('再试一次');
  store.select(next);
  const items = unsavedItems(store.snapshot());
  expect(items).toMatchObject([{ kind: 'failed', key: taskKey(day, task.id) }]);
  const bannerHtml = renderToStaticMarkup(<UnsavedNotice items={items} handlers={noticeHandlers} />);
  expect(bannerHtml).toContain('再试一次');
  expect(bannerHtml).toContain('去看看');
};

it('shows 再试一次 and lists an interrupted syllable note on other days',
  { meta: { guards: ['R387.15'] } }, async () => {
    const { store, put } = setup();
    const row = store.actions(day, task);
    row.type('note', '今天我很高兴');
    row.compose('note');
    row.type('note', '今天我很高兴yin wei', true);
    store.leave();
    await vi.advanceTimersByTimeAsync(0);
    store.show(day);
    expectDraftRetryUi(store.snapshot().entries[taskKey(day, task.id)]!, store);
    expect(put).toHaveBeenCalledTimes(1);
    store.actions(day, task).retry();
    expect(put).toHaveBeenLastCalledWith(task.id, day, { note: '今天我很高兴yin wei' });
  });

const failThenCompose = async (patch: Partial<Pick<Task, 'done' | 'minutes' | 'difficulty'>> | 'note') => {
  const fail = deferred<Task>();
  const retry = deferred<Task>();
  const { store, put } = setup();
  put.mockReturnValueOnce(fail.promise).mockReturnValueOnce(retry.promise);
  const row = store.actions(day, task);
  if (patch === 'note') { row.type('note', '今天'); row.flush('note'); }
  else row.set(patch);
  fail.reject(new Error('offline'));
  await vi.advanceTimersByTimeAsync(0);
  const baseText = patch === 'note' ? '今天' : '';
  row.compose('note');
  row.type('note', baseText + 'wo', true);
  await vi.advanceTimersByTimeAsync(800);
  return { store, put, row, retry, baseText };
};

const checkOpenSyllableAfterFailure = async (
  patch: Partial<Pick<Task, 'done' | 'minutes' | 'difficulty'>> | 'note',
  expected: Record<string, unknown>,
) => {
  const { store, put, row, retry, baseText } = await failThenCompose(patch);
  const entry = store.snapshot().entries[taskKey(day, task.id)]!;
  expect(put).toHaveBeenCalledTimes(1);
  expect(saveMessage(entry)).toBe('没保存。');
  const html = renderToStaticMarkup(<TaskCard task={{ ...task, note: baseText + 'wo' }} entry={entry} actions={cardActions} open />);
  expect(html).toContain('再试一次');
  row.retry();
  expect(put).toHaveBeenCalledTimes(2);
  expect(put).toHaveBeenLastCalledWith(task.id, day, expected);
  expect(saveMessage(store.snapshot().entries[taskKey(day, task.id)])).toBe('正在保存…');
  retry.resolve({ ...task, ...expected });
  await vi.advanceTimersByTimeAsync(0);
  expect(saveMessage(store.snapshot().entries[taskKey(day, task.id)])).not.toBe('正在保存…');
};

it('keeps 没保存。 and 再试一次 when an open syllable is typed after any failed save',
  { meta: { guards: ['R387.22'] } }, async () => {
    await checkOpenSyllableAfterFailure('note', { note: '今天' });
    await checkOpenSyllableAfterFailure({ done: true }, { done: true });
    await checkOpenSyllableAfterFailure({ minutes: 20 }, { minutes: 20 });
    await checkOpenSyllableAfterFailure({ difficulty: 'hard' }, { difficulty: 'hard' });
  });

it('sends a parked time value when 再试一次 is clicked',
  { meta: { guards: ['R387.23'] } }, async () => {
    const { store, put } = setup();
    const row = store.actions(day, task);
    row.compose('minutes');
    row.type('minutes', '25', true);
    store.leave();
    await vi.advanceTimersByTimeAsync(0);
    expect(put).not.toHaveBeenCalled();
    store.show(day);
    const entry = store.snapshot().entries[taskKey(day, task.id)]!;
    expect(saveMessage(entry)).toBe('没保存。');
    store.actions(day, task).retry();
    expect(put).toHaveBeenCalledExactlyOnceWith(task.id, day, { minutes: 25 });
  });
