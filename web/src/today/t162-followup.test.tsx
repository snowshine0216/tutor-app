import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TaskRequestError, type Task, type Week } from './api';
import { day as DAY, task } from './fixtures.test-helper';
import { buildRequest, formFor } from './form';
import { submitParentSave } from './parent-submit';
import { createTodayStore } from './store';
import { makeAccess } from './t162-forms.helper';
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

describe('T162 follow-ups', () => {
  it('carries 601 minutes to the new task id on 只改这一天 and clears when fixed or emptied', { meta: { guards: ['R397.37'] } }, async () => {
    let rows: Task[] = [daily];
    const store = createTodayStore({
      get: async () => weekOf(rows),
      put: async (id, _d, patch) => ({ ...(rows.find((r) => r.id === id) ?? splitTask), ...patch }),
    }, DAY);
    store.show(DAY); await flush();
    store.actions(DAY, daily).type('minutes', '601', false);
    const draft = { ...formFor(DAY, daily), title: splitTask.title, scope: 'day' as const };
    const req = buildRequest(draft, DAY, daily).request!;
    const { access } = makeAccess(store);
    await submitParentSave(access, { key: 'edit-1', day: DAY, request: req, deleting: false, draft, task: daily }, async () => {
      rows = [splitTask];
      return { id: splitTask.id };
    });
    await flush();
    expect(store.snapshot().entries[taskKey(DAY, daily.id)]).toBeUndefined();
    const moved = store.snapshot().entries[taskKey(DAY, splitTask.id)];
    expect(moved?.rawMinutes).toBe('601');
    const html = renderToStaticMarkup(<TaskCard task={splitTask} entry={moved} open actions={{ ...store.actions(DAY, splitTask), toggle: noop }} />);
    expect(html).toContain('value="601"');
    expect(html).toContain('请填 1 到 600 的整数。');
    const hidden = unsavedItems({ ...store.snapshot(), dayShown: false });
    expect(hidden).toMatchObject([{ kind: 'failed', key: taskKey(DAY, splitTask.id), text: expect.stringContaining('的用时还没保存。') }]);
    store.actions(DAY, splitTask).type('minutes', '20', false);
    store.actions(DAY, splitTask).flush('minutes'); await flush();
    expect(unsavedItems({ ...store.snapshot(), dayShown: false })).toEqual([]);
    store.actions(DAY, splitTask).type('minutes', '601', false);
    store.actions(DAY, splitTask).type('minutes', '', false);
    store.actions(DAY, splitTask).flush('minutes'); await flush();
    expect(unsavedItems({ ...store.snapshot(), dayShown: false })).toEqual([]);
  });

  it('says the task is gone with 不要了 (no 去看看) when 601 is typed and another device deletes it', { meta: { guards: ['R397.38'] } }, async () => {
    let rows: Task[] = [daily];
    const store = createTodayStore({
      get: async () => weekOf(rows),
      put: async () => daily,
    }, DAY);
    store.show(DAY); await flush();
    store.actions(DAY, daily).type('minutes', '601', false);
    // While reloading, the task must not be treated as gone.
    const reloading = { ...store.snapshot(), dayShown: false, weeks: { [DAY]: { load: 'loading' as const, data: weekOf([]) } } };
    expect(unsavedItems(reloading)).toMatchObject([{ kind: 'failed', text: expect.stringContaining('的用时还没保存。') }]);
    expect((unsavedItems(reloading)[0] as Extract<UnsavedItem, { kind: 'failed' }>).gone).toBeFalsy();
    rows = [];
    store.refresh(); await flush();
    for (const dayShown of [true, false]) {
      const items = unsavedItems({ ...store.snapshot(), dayShown });
      expect(items).toMatchObject([{
        kind: 'failed',
        key: taskKey(DAY, daily.id),
        gone: true,
        canRetry: false,
        text: expect.stringMatching(/用时还没保存.*已经没有了/),
      }]);
      const html = renderToStaticMarkup(<UnsavedNotice items={items} handlers={baseHandlers} />);
      expect(html).toContain('不要了');
      expect(html).not.toContain('去看看');
    }
    const dismiss = (store as unknown as { dismissInvalidMinutes: (k: string) => void }).dismissInvalidMinutes;
    expect(typeof dismiss).toBe('function');
    dismiss(taskKey(DAY, daily.id));
    expect(unsavedItems({ ...store.snapshot(), dayShown: false })).toEqual([]);
  });

  it('names a failed save and a too_long note while covered by ParentForm without doubling when visible', { meta: { guards: ['R397.39'] } }, async () => {
    let failMode: 'network' | 'too_long' = 'network';
    const store = createTodayStore({
      get: async () => weekOf([task]),
      put: async () => {
        if (failMode === 'too_long') throw new TaskRequestError(409, 'too_long', '对方很长的备注');
        throw new Error('offline');
      },
    }, DAY);
    store.show(DAY); await flush();
    store.actions(DAY, task).type('note', '没存上的备注', false);
    store.actions(DAY, task).flush('note'); await flush();
    const editing = { day: DAY, id: task.id };
    expect(unsavedItems(store.snapshot())).toEqual([]);
    const covered = unsavedItems(store.snapshot(), undefined, editing);
    expect(covered).toMatchObject([{ kind: 'failed', key: taskKey(DAY, task.id), text: expect.stringContaining('还没保存。') }]);
    const html = renderToStaticMarkup(<UnsavedNotice items={covered} handlers={baseHandlers} />);
    expect(html).toContain('再试一次');
    expect(html).toContain('去看看');
    failMode = 'too_long';
    store.actions(DAY, task).retry(); await flush();
    expect(unsavedItems(store.snapshot())).toEqual([]);
    const coveredLong = unsavedItems(store.snapshot(), undefined, editing);
    expect(coveredLong).toMatchObject([{ kind: 'failed', key: taskKey(DAY, task.id), canRetry: false, text: expect.stringContaining('放不下') }]);
    const htmlLong = renderToStaticMarkup(<UnsavedNotice items={coveredLong} handlers={baseHandlers} />);
    expect(htmlLong).not.toContain('再试一次');
    expect(htmlLong).toContain('去看看');
  });
});
