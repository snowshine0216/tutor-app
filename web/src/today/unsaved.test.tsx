import { afterEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TaskRequestError, type Task, type Week } from './api';
import { day, deferred, task } from './fixtures.test-helper';
import { buildDelete, buildRequest, formFor, type FormDraft } from './form';
import { persistForm } from './parent-save';
import { submitParentSave, type ParentSaveAccess } from './parent-submit';
import { createTodayStore } from './store';
import { typingEvents } from './TaskDetails';
import { TaskSection } from './TaskSection';
import { UnsavedNotice } from './UnsavedNotice';
import { isFormDirty, lostLabels, unsavedItems, visibleUnsaved, type ParentNotice } from './unsaved';

const dec15 = '2026-12-15';
const dec29 = '2026-12-29';
const week = (tasks: Task[] = [task], date = day): Week => ({ days: [{ day: date, tasks }] });
const noop = () => undefined;
const makeAccess = (store: ReturnType<typeof createTodayStore>): ParentSaveAccess => ({
  running: { current: false }, revision: { current: 0 }, mounted: { current: true },
  setBusy: vi.fn(), setFeedback: vi.fn(), close: vi.fn(), store,
});
const draftFor = (overrides: Partial<FormDraft> = {}): FormDraft => ({
  ...formFor(day), title: '口算练习', repeat: 'weekly', weekdays: [1, 3], endDay: '2027-01-10', ...overrides,
});
const handlers = (openDisabled = false) => ({
  openParent: noop, dismissParent: noop, dismissGone: noop, dismissGoneNote: noop,
  retryEntry: noop, viewEntry: noop, retryPhoto: noop, dismissPhoto: noop, openDisabled,
});
const leaveAndSettle = async (
  access: ParentSaveAccess, job: Parameters<typeof submitParentSave>[1], settle: () => void, send: () => Promise<{ id?: string }>,
) => {
  const run = submitParentSave(access, job, send);
  access.revision.current += 1;
  settle();
  await run;
};
afterEach(() => { vi.useRealTimers(); });

it('renders at most three unsaved lines inside role status and reports the remaining count', () => {
  const notices: ParentNotice[] = [1, 2, 3, 4, 5].map((n) => ({
    key: `k${n}`, day, title: `任务${n}`, deleting: false, missing: false, blocked: false, draft: draftFor({ title: `任务${n}` }),
  }));
  const items = unsavedItems({ day, today: day, entries: {}, weeks: {}, epoch: 0, visible: true, parentNotices: notices });
  expect(visibleUnsaved(items).more).toBe(2);
  const html = renderToStaticMarkup(<TaskSection isToday load="ready" tasks={[]} retry={noop}
    banner={<UnsavedNotice items={items} handlers={handlers(true)} />} />);
  for (const text of ['role="status"', '「任务1」没有保存好。', '「任务3」没有保存好。', '还有 2 条', 'disabled=""']) {
    expect(html).toContain(text);
  }
  expect(html).not.toContain('「任务4」没有保存好。');
});

it('tracks dirty drafts and formats lost record labels', () => {
  expect(isFormDirty(formFor(day), day)).toBe(false);
  expect(isFormDirty({ ...formFor(day), title: '新' }, day)).toBe(true);
  expect(isFormDirty({ ...formFor(day, task), weekdays: [3, 1] }, day, task)).toBe(false);
  expect(isFormDirty({ ...formFor(day, task), scope: 'onward' }, day, task)).toBe(true);
  expect(lostLabels({ done: true, minutes: 25, difficulty: 'hard' })).toEqual(['做完了', '25 分钟', '有点难']);
  expect(lostLabels({ done: false, minutes: null, difficulty: null })).toEqual(['没做完', '清空了用时', '清空了难度']);
});

const checkLeftParentFailures = async (access: ParentSaveAccess, store: ReturnType<typeof createTodayStore>) => {
  const draft = draftFor();
  const request = buildRequest(draft, day).request!;
  const s1 = deferred<{ id?: string }>();
  await leaveAndSettle(access, { key: 'add-1', day, request, deleting: false, draft }, () => s1.reject(new TaskRequestError(500)), () => s1.promise);
  const s2 = deferred<{ id?: string }>();
  await leaveAndSettle(access, { key: 'del-1', day, request: buildDelete(task, day, 'day'), deleting: true, draft: formFor(day, task), task },
    () => s2.reject(new TaskRequestError(500)), () => s2.promise);
  const s3 = deferred<{ id?: string }>();
  await leaveAndSettle(access, { key: 'miss-1', day, request: buildRequest(draft, day, task).request!, deleting: false, draft, task },
    () => s3.reject(new TaskRequestError(409)), () => s3.promise);
  expect(unsavedItems(store.snapshot()).map((i) => i.text)).toEqual([
    '「口算练习」没有保存好。', '「口算练习」没有删掉。', '「口算练习」没有保存好：这个任务这天已经没有了。',
  ]);
};

const checkLeftParentRetryAndBlock = async (access: ParentSaveAccess, store: ReturnType<typeof createTodayStore>) => {
  const draft = draftFor();
  const request = buildRequest(draft, day).request!;
  const ok = deferred<{ id?: string }>();
  await leaveAndSettle(access, { key: 'add-1', day, request, deleting: false, draft }, () => ok.resolve({ id: 'new-1' }), () => ok.promise);
  expect(store.snapshot().parentNotices?.some((n) => n.key === 'add-1')).toBe(false);
  expect(access.setFeedback).not.toHaveBeenCalledWith({ text: '已保存。' });
  store.actions(day, task).compose('note');
  store.actions(day, task).type('note', 'ni', true);
  await leaveAndSettle(access, { key: 'blk-1', day, request: buildRequest(draft, day, task).request!, deleting: false, draft, task },
    noop, async () => ({ id: task.id }));
  expect(store.snapshot().parentNotices?.find((n) => n.key === 'blk-1')).toMatchObject({ blocked: true });
  store.dismissParentNotice('blk-1');
  expect(store.snapshot().parentNotices?.find((n) => n.key === 'blk-1')).toBeUndefined();
};

it('reports failed, deleted, missing and blocked parent saves left before answering and clears on retry',
  { meta: { guards: ['R387.8'] } }, async () => {
    const store = createTodayStore({ get: async () => week(), put: async () => task }, day);
    const access = makeAccess(store);
    await checkLeftParentFailures(access, store);
    await checkLeftParentRetryAndBlock(access, store);
  });

const checkGoneRecordAway = async () => {
  const gone = deferred<Task>();
  const store = createTodayStore({ get: async () => week([]), put: () => gone.promise }, day);
  store.show(day);
  store.actions(day, task).set({ done: true, minutes: 25, difficulty: 'hard' });
  store.select(dec29);
  gone.reject(new TaskRequestError(409));
  await Promise.resolve();
  expect(unsavedItems(store.snapshot())).toMatchObject([{
    kind: 'gone-record', text: '「口算练习」12月28日的记录没有保存：这个任务那天已经没有了。', detail: '做完了 · 25 分钟 · 有点难',
  }]);
  expect(store.snapshot().goneNotice).toBeUndefined();
  store.select(day); store.leave(); store.show(day);
  await Promise.resolve();
  expect(store.snapshot().goneRecords).toHaveLength(1);
  store.dismissGoneRecord(`${day}/${task.id}`);
  expect(store.snapshot().goneRecords).toEqual([]);
};

const checkGoneNoteAway = async () => {
  const noteGone = deferred<Task>();
  const noteStore = createTodayStore({ get: async () => week([]), put: () => noteGone.promise }, day);
  noteStore.show(day);
  noteStore.actions(day, task).type('note', '留着');
  noteStore.select(dec29);
  noteGone.reject(new TaskRequestError(404));
  await Promise.resolve();
  expect(unsavedItems(noteStore.snapshot())).toMatchObject([{ kind: 'gone-note', text: '12月28日「口算练习」：你写的备注还没有保存。' }]);
  noteStore.select(day);
  expect(unsavedItems(noteStore.snapshot())).toEqual([]);
};

it('keeps lost done, time and difficulty notices when away and never doubles with the on-day notice',
  { meta: { guards: ['R387.9'] } }, async () => {
    await checkGoneRecordAway();
    await checkGoneNoteAway();
  });

it('shows a failed save of another day with retry without leaving and hides it on the same day',
  { meta: { guards: ['R387.10'] } }, async () => {
    const first = deferred<Task>();
    const retry = deferred<Task>();
    const put = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(retry.promise);
    const store = createTodayStore({ get: async () => week([task], dec15), put }, dec15);
    store.show(dec15);
    store.actions(dec15, task).set({ done: true });
    first.reject(new TaskRequestError(500));
    await Promise.resolve();
    expect(unsavedItems(store.snapshot())).toEqual([]);
    store.select(day);
    expect(unsavedItems(store.snapshot())).toMatchObject([{ kind: 'failed', text: '12月15日的「口算练习」还没保存。' }]);
    store.actions(dec15, task).retry();
    expect(store.snapshot().day).toBe(day);
    retry.resolve({ ...task, done: true });
    await Promise.resolve();
    expect(unsavedItems(store.snapshot())).toEqual([]);
  });

const checkBlurSavesNow = () => {
  const flushSpy = vi.fn();
  const saveNow = vi.fn(async () => ({ ...task, note: '立刻' }));
  const fastRow = createTodayStore({ get: async () => week(), put: saveNow }, day).actions(day, task);
  typingEvents('note', { ...fastRow, flush: flushSpy }, { current: false }).onBlur();
  expect(flushSpy).toHaveBeenCalledExactlyOnceWith('note');
  fastRow.type('note', '立刻');
  expect(saveNow).not.toHaveBeenCalled();
  fastRow.flush('note');
  expect(saveNow).toHaveBeenCalledExactlyOnceWith(task.id, day, { note: '立刻' });
};

it('verifies day-dependent missing notice, unsaved-text parent blocking, and immediate save on blur',
  { meta: { guards: ['R387.11'] } }, async () => {
    vi.useFakeTimers();
    const onDay = deferred<Task>();
    const sameStore = createTodayStore({ get: async () => week([]), put: () => onDay.promise }, day);
    sameStore.show(day);
    sameStore.actions(day, task).set({ done: true });
    onDay.reject(new TaskRequestError(409));
    await vi.advanceTimersByTimeAsync(0);
    expect(sameStore.snapshot().goneNotice).toBe(day);
    expect(sameStore.snapshot().goneRecords).toEqual([]);
    const blockStore = createTodayStore({ get: async () => week(), put: async () => task }, day);
    blockStore.show(day);
    blockStore.actions(day, task).compose('note');
    blockStore.actions(day, task).type('note', 'ni', true);
    const send = vi.fn();
    await expect(persistForm(blockStore.waitForTask, send, buildRequest(draftFor(), day, task).request!, task.id)).resolves.toBe('blocked');
    expect(send).not.toHaveBeenCalled();
    checkBlurSavesNow();
  });
