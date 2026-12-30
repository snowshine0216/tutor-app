import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TaskRequestError, type Task, type Week } from './api';
import { day as DAY, deferred, task } from './fixtures.test-helper';
import { buildRequest, formFor } from './form';
import { submitParentSave } from './parent-submit';
import { createTodayStore } from './store';
import { makeAccess } from './t162-forms.helper';
import { remapPhotoRecord } from './photo-store-ops';
import { TaskCard } from './TaskCard';
import { unsavedItems, type UnsavedItem } from './unsaved';
import { UnsavedNotice } from './UnsavedNotice';
import { taskKey } from './writes';

const flush = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); };
const noop = () => undefined;
const baseHandlers = {
  openParent: noop, dismissParent: noop, dismissGone: noop, dismissGoneNote: noop,
  dismissMinutes: noop, retryEntry: noop, viewEntry: noop, retryPhoto: noop, dismissPhoto: noop, openDisabled: false,
};
const daily: Task = { ...task, id: 'rep-1', title: '每天口算', repeat: 'daily' };
const splitTask: Task = { ...daily, id: 'rep-day-2', title: '今天改题', repeat: 'none' };
const weekOf = (rows: Task[], d = DAY): Week => ({ days: [{ day: d, tasks: rows }] });

const checkSplitCarry = async (nextTitle = splitTask.title) => {
  let rows: Task[] = [daily];
  const store = createTodayStore({
    get: async () => weekOf(rows),
    put: async (id, _d, patch) => ({ ...(rows.find((r) => r.id === id) ?? { ...splitTask, title: nextTitle }), ...patch }),
  }, DAY);
  store.show(DAY); await flush();
  store.actions(DAY, daily).type('minutes', '601', false);
  const draft = { ...formFor(DAY, daily), title: nextTitle, scope: 'day' as const };
  const { access } = makeAccess(store);
  await submitParentSave(access, { key: 'edit-1', day: DAY, request: buildRequest(draft, DAY, daily).request!, deleting: false, draft, task: daily }, async () => {
    rows = [{ ...splitTask, title: nextTitle }]; return { id: splitTask.id };
  });
  await flush();
  return store;
};

const assertNoticeTitle = (store: ReturnType<typeof createTodayStore>, d: string, id: string, title: string) => {
  const found = unsavedItems({ ...store.snapshot(), dayShown: false }).find((i) => i.key === taskKey(d, id));
  expect(found).toMatchObject({ kind: 'failed', text: expect.stringContaining(`「${title}」的用时还没保存。`) });
};

const checkRenamedMinutesTitle = async (
  base: Task, scope: 'day' | 'onward', newId: string, newTitle: string,
  dayRows: (t: Task) => Week, detail = base.detail, earlierDay?: string,
) => {
  let rows: Task[] = [base];
  let held: ReturnType<typeof deferred<Week>> | undefined;
  const store = createTodayStore({ get: async () => (held ? held.promise : dayRows(rows[0]!)), put: async () => rows[0]! }, DAY);
  store.show(DAY); await flush();
  store.actions(DAY, base).type('minutes', '601', false);
  if (earlierDay) store.actions(earlierDay, base).type('minutes', '601', false);
  const draft = { ...formFor(DAY, base), title: newTitle, detail, scope };
  held = deferred<Week>();
  await submitParentSave(makeAccess(store).access, { key: 'ren-1', day: DAY, request: buildRequest(draft, DAY, base).request!, deleting: false, draft, task: base }, async () => {
    rows = [{ ...base, id: newId, title: newTitle, detail, ...(scope === 'day' ? { repeat: 'none' as const } : {}) }]; return { id: newId };
  });
  assertNoticeTitle(store, DAY, newId, newTitle);
  if (earlierDay) assertNoticeTitle(store, earlierDay, base.id, base.title);
  held.resolve(dayRows(rows[0]!)); await flush();
  assertNoticeTitle(store, DAY, newId, newTitle);
};

const checkRenameTitles = async () => {
  await checkRenamedMinutesTitle(daily, 'day', splitTask.id, '今天改题', (t) => weekOf([t]));
  await checkRenamedMinutesTitle(daily, 'day', splitTask.id, daily.title, (t) => weekOf([t]), '只改说明');
  const prev = '2026-12-27';
  await checkRenamedMinutesTitle(daily, 'onward', daily.id, '以后改题', (t) => ({ days: [{ day: prev, tasks: [daily] }, { day: DAY, tasks: [t] }] }), daily.detail, prev);
  const oneOff: Task = { ...task, id: 'one-1', title: '单次旧名', repeat: 'none' };
  await checkRenamedMinutesTitle(oneOff, 'onward', oneOff.id, '单次新名', (t) => weekOf([t]));
  const photos = { [taskKey(DAY, daily.id)]: { title: daily.title, busy: 'idle' as const, error: true, message: '没存好' } };
  expect(remapPhotoRecord(photos, { oldId: daily.id, newId: splitTask.id, day: DAY, scope: 'day', title: '新照片名' })?.[taskKey(DAY, splitTask.id)]?.title).toBe('新照片名');
  expect(remapPhotoRecord(photos, { oldId: daily.id, newId: daily.id, day: DAY, scope: 'onward', title: '同号新名' })?.[taskKey(DAY, daily.id)]?.title).toBe('同号新名');
};

const assertSplitEditableAndClearable = async (store: ReturnType<typeof createTodayStore>) => {
  expect(store.snapshot().entries[taskKey(DAY, daily.id)]).toBeUndefined();
  const moved = store.snapshot().entries[taskKey(DAY, splitTask.id)];
  expect(moved?.rawMinutes).toBe('601');
  const html = renderToStaticMarkup(<TaskCard task={splitTask} entry={moved} open actions={{ ...store.actions(DAY, splitTask), toggle: noop }} />);
  expect(html).toContain('value="601"');
  expect(html).toContain('请填 1 到 600 的整数。');
  expect(unsavedItems({ ...store.snapshot(), dayShown: false })).toMatchObject([{ kind: 'failed', key: taskKey(DAY, splitTask.id), text: expect.stringContaining('的用时还没保存。') }]);
  store.actions(DAY, splitTask).type('minutes', '20', false); store.actions(DAY, splitTask).flush('minutes'); await flush();
  expect(unsavedItems({ ...store.snapshot(), dayShown: false })).toEqual([]);
  store.actions(DAY, splitTask).type('minutes', '601', false); store.actions(DAY, splitTask).type('minutes', '', false);
  store.actions(DAY, splitTask).flush('minutes'); await flush();
  expect(unsavedItems({ ...store.snapshot(), dayShown: false })).toEqual([]);
};

const assertGoneMinutesNotice = (store: ReturnType<typeof createTodayStore>) => {
  for (const dayShown of [true, false]) {
    const items = unsavedItems({ ...store.snapshot(), dayShown });
    expect(items).toMatchObject([{ kind: 'failed', key: taskKey(DAY, daily.id), gone: true, canRetry: false, text: expect.stringMatching(/用时还没保存.*已经没有了/) }]);
    const html = renderToStaticMarkup(<UnsavedNotice items={items} handlers={baseHandlers} />);
    expect(html).toContain('不要了');
    expect(html).not.toContain('去看看');
  }
  store.dismissInvalidMinutes(taskKey(DAY, daily.id));
  expect(unsavedItems({ ...store.snapshot(), dayShown: false })).toEqual([]);
};

const checkGoneMinutes = async () => {
  let rows: Task[] = [daily];
  const store = createTodayStore({ get: async () => weekOf(rows), put: async () => daily }, DAY);
  store.show(DAY); await flush();
  store.actions(DAY, daily).type('minutes', '601', false);
  const reloading = { ...store.snapshot(), dayShown: false, weeks: { [DAY]: { load: 'loading' as const, data: weekOf([]) } } };
  expect((unsavedItems(reloading)[0] as Extract<UnsavedItem, { kind: 'failed' }>).gone).toBeFalsy();
  rows = []; store.refresh(); await flush();
  assertGoneMinutesNotice(store);
};

const assertCovered = (store: ReturnType<typeof createTodayStore>, match: RegExp | string, hasRetry: boolean) => {
  expect(unsavedItems(store.snapshot())).toEqual([]);
  const items = unsavedItems(store.snapshot(), undefined, { day: DAY, id: task.id });
  expect(items).toMatchObject([{ kind: 'failed', key: taskKey(DAY, task.id), text: expect.stringMatching(match) }]);
  const html = renderToStaticMarkup(<UnsavedNotice items={items} handlers={baseHandlers} />);
  if (hasRetry) expect(html).toContain('再试一次');
  else expect(html).not.toContain('再试一次');
  expect(html).toContain('去看看');
};

const checkCoveredSaves = async () => {
  let failMode: 'network' | 'too_long' = 'network';
  const store = createTodayStore({
    get: async () => weekOf([task]),
    put: async () => { if (failMode === 'too_long') throw new TaskRequestError(409, 'too_long', '对方很长的备注'); throw new Error('offline'); },
  }, DAY);
  store.show(DAY); await flush();
  store.actions(DAY, task).type('note', '没存上的备注', false); store.actions(DAY, task).flush('note'); await flush();
  assertCovered(store, '还没保存。', true);
  failMode = 'too_long'; store.actions(DAY, task).retry(); await flush();
  assertCovered(store, '放不下', false);
};

describe('T162 follow-ups', () => {
  it('carries 601 minutes to the new task id on 只改这一天 and clears when fixed or emptied', { meta: { guards: ['R397.37'] } }, async () => {
    await assertSplitEditableAndClearable(await checkSplitCarry());
  });
  it('says the task is gone with 不要了 (no 去看看) when 601 is typed and another device deletes it', { meta: { guards: ['R397.38'] } }, checkGoneMinutes);
  it('names a failed save and a too_long note while covered by ParentForm without doubling when visible', { meta: { guards: ['R397.39'] } }, checkCoveredSaves);
  it('updates the task title in unsavable minutes notices immediately and after reload on split, kept-title split, onward and one-off renames', { meta: { guards: ['R397.46'] } }, checkRenameTitles);
});
