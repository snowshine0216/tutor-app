import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DiarySection } from '../diary/DiarySection';
import { createDiaryStore } from '../diary/store';
import { TaskRequestError, type Task, type Week } from '../today/api';
import { day as DAY, deferred, task } from '../today/fixtures.test-helper';
import { buildRequest, formFor } from '../today/form';
import { PHOTO_MSG } from '../today/photo-state';
import { createTodayStore } from '../today/store';
import { unsavedItems, type ParentNotice } from '../today/unsaved';
import { UnsavedNotice } from '../today/UnsavedNotice';
import { taskKey } from '../today/writes';

const NEXT = '2026-12-29';
const week = (tasks: Task[] = [task], date = DAY): Week => ({ days: [{ day: date, tasks }] });
const flush = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); };
const noop = () => undefined;

const baseHandlers = {
  openParent: noop, dismissParent: noop, dismissGone: noop, dismissGoneNote: noop,
  retryEntry: noop, viewEntry: noop, retryPhoto: noop, dismissPhoto: noop, openDisabled: false,
};

const makeParentNotice = (n: number): ParentNotice => ({
  key: `add-${n}`, day: DAY, title: `任务${n}`, deleting: false, missing: false, blocked: false,
  draft: { ...formFor(DAY), title: `任务${n}` },
});

describe('T165 review2 notices and diary banner', () => {
  it('names 601 and open-syllable minutes in notices when the card is hidden', { meta: { guards: ['R396.25'] } }, async () => {
    const store = createTodayStore({ get: async (d) => week([task], d), put: async () => task }, DAY);
    store.show(DAY); await flush();
    store.actions(DAY, task).type('minutes', '601', false);
    expect(unsavedItems(store.snapshot())).toEqual([]);
    store.setDayShown(false);
    expect(unsavedItems(store.snapshot())).toMatchObject([{ kind: 'failed', text: expect.stringContaining(`「${task.title}」的用时还没保存。`) }]);
    store.setDayShown(true);
    store.select(NEXT);
    expect(unsavedItems(store.snapshot())).toMatchObject([{ kind: 'failed', text: expect.stringContaining(`「${task.title}」的用时还没保存。`) }]);
    store.select(DAY);
    store.actions(DAY, task).compose('minutes');
    store.actions(DAY, task).type('minutes', 'pin', true);
    store.select(NEXT);
    expect(unsavedItems(store.snapshot())).toMatchObject([{ kind: 'failed', text: expect.stringContaining(`「${task.title}」的用时还没保存。`) }]);
    expect(store.snapshot().entries[taskKey(DAY, task.id)]?.rawMinutes).toBe('pin');
  });

  it('names 409 too_many_photos in notices when switching to month', { meta: { guards: ['R396.27'] } }, async () => {
    const up = deferred<{ photos: { name: string; url: string }[] }>();
    const store = createTodayStore({
      get: async (d) => week([task], d), put: async () => task,
      shrink: async () => ({ base64: 'AAA=', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,AAA=' }),
      postPhoto: () => up.promise,
    }, DAY);
    store.show(DAY); await flush();
    const pick = store.photoActions(DAY, task).pick(new File(['x'], '7.png', { type: 'image/png' }));
    store.setDayShown(false);
    up.reject(new TaskRequestError(409, 'too_many_photos'));
    await pick; await flush();
    expect(unsavedItems(store.snapshot())).toMatchObject([{ kind: 'photo', canRetry: false, text: expect.stringContaining(PHOTO_MSG.tooMany) }]);
    store.dismissPhoto(taskKey(DAY, task.id));
    expect(unsavedItems(store.snapshot())).toEqual([]);
  });

  it('deduplicates a derived open parent form notice in week/month view', { meta: { guards: ['R396.24'] } }, async () => {
    const store = createTodayStore({ get: async (d) => week([task], d), put: async () => task }, DAY);
    store.show(DAY); await flush();
    const stored = makeParentNotice(1);
    store.addParentNotice(stored);
    const updated: ParentNotice = { ...stored, title: '改过后' };
    const items = (unsavedItems as (s: ReturnType<typeof store.snapshot>, d?: undefined, e?: undefined, p?: ParentNotice) => ReturnType<typeof unsavedItems>)(
      { ...store.snapshot(), dayShown: false }, undefined, undefined, updated,
    );
    expect(items.filter((i) => i.kind === 'parent')).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: 'parent', key: 'add-1', text: '「改过后」没有保存好。' });
  });

  it('renders 还有 1 条 as a button to show all notices', { meta: { guards: ['R396.28'] } }, () => {
    const items = [1, 2, 3, 4].map((n) => {
      const notice = makeParentNotice(n);
      return { kind: 'parent' as const, key: notice.key, notice, text: `「${notice.title}」没有保存好。` };
    });
    const html = renderToStaticMarkup(<UnsavedNotice items={items} handlers={baseHandlers} />);
    expect(html).toContain('<button');
    expect(html).toContain('还有 1 条');
    expect(buildRequest(makeParentNotice(1).draft, DAY).request).toBeTruthy();
  });

  it('shows 日记没有加载出来 and retry while keeping cached text editable', { meta: { guards: ['R396.32'] } }, async () => {
    let failNext = false;
    const diary = createDiaryStore({
      get: async () => { if (failNext) throw new Error('offline'); return { days: [{ day: DAY, text: '旧日记', version: 1 }] }; },
      put: async (d, b) => ({ day: d, text: b.text, version: 2, merged: false }),
    }, DAY);
    diary.show(DAY); await flush();
    failNext = true;
    diary.retryLoad(DAY); await flush();
    expect(diary.snapshot().weeks[DAY]?.load).toBe('failed');
    const html = renderToStaticMarkup(<DiarySection day={DAY} today={DAY} diary={{ state: diary.snapshot(), store: diary }} />);
    expect(html).toContain('日记没有加载出来。');
    expect(html).toContain('再试一次');
    expect(html).toContain('旧日记');
    expect(html).not.toMatch(/<textarea[^>]*disabled/);
  });
});
