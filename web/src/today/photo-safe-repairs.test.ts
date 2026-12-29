import { expect, it, vi } from 'vitest';
import { TaskRequestError, type Task, type TaskPhoto, type Week } from './api';
import { day, deferred, task } from './fixtures.test-helper';
import { buildRequest, formFor } from './form';
import { submitParentSave, type ParentSaveAccess } from './parent-submit';
import { PHOTO_MSG } from './photo-state';
import { createTodayStore } from './store';
import { unsavedItems } from './unsaved';
import { dayTasks } from './view';
import { taskKey } from './writes';
import type { Photo } from '../photo';

const nextDay = '2026-12-29';
const photo1: Photo = { base64: 'AAA=', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,AAA=' };
const p1: TaskPhoto = { name: 'p1.jpg', url: '/api/photos/p1.jpg' };
const p2: TaskPhoto = { name: 'p2.jpg', url: '/api/photos/p2.jpg' };
const p3: TaskPhoto = { name: 'p3.jpg', url: '/api/photos/p3.jpg' };
const fakeFile = new File(['x'], 'sheet.png', { type: 'image/png' });
const week = (tasks: Task[], date = day): Week => ({ days: [{ day: date, tasks }] });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const makeAccess = (store: ReturnType<typeof createTodayStore>): ParentSaveAccess => ({
  running: { current: false }, revision: { current: 0 }, mounted: { current: true },
  setBusy: () => undefined, setFeedback: () => undefined, close: () => undefined, store,
});

it('names a failed or held photo in notices while the parent form covers its card', { meta: { guards: ['R391.27'] } }, async () => {
  const postPhoto = vi.fn().mockRejectedValueOnce(new TaskRequestError(500));
  const store = createTodayStore({ get: async () => week([{ ...task, photos: [p1] }]), put: async () => task, postPhoto, shrink: async () => photo1 }, day);
  store.show(day); await flush();
  await store.photoActions(day, task).pick(fakeFile);
  expect(unsavedItems(store.snapshot())).toEqual([]);
  const covered = (unsavedItems as (s: ReturnType<typeof store.snapshot>, d?: undefined, editing?: { day: string; id: string }) => ReturnType<typeof unsavedItems>)(
    store.snapshot(), undefined, { day, id: task.id },
  );
  expect(covered).toMatchObject([{ kind: 'photo', day, id: task.id, canRetry: true, text: `「${task.title}」12月28日的照片还没保存。` }]);
});

it('keeps a refused removal on the new task id after a parent edit splits the task', { meta: { guards: ['R391.28'] } }, async () => {
  const del = deferred<{ photos: TaskPhoto[] }>();
  const get = vi.fn().mockResolvedValueOnce(week([{ ...task, photos: [p1] }])).mockResolvedValue(week([{ ...task, id: 't2', title: '新名字', photos: [p1] }]));
  const store = createTodayStore({ get, put: async () => task, deletePhoto: () => del.promise }, day);
  store.show(day); await flush();
  const removing = store.photoActions(day, task).remove(p1.name);
  const draft = { ...formFor(day, task), title: '新名字', scope: 'day' as const };
  const edit = submitParentSave(makeAccess(store), {
    key: 'edit-1', day, request: buildRequest(draft, day, task).request!, deleting: false, draft, task,
  }, async () => ({ id: 't2' }));
  await flush();
  del.reject(new TaskRequestError(500));
  await removing; await edit; await flush();
  expect(store.snapshot().photos?.[taskKey(day, 't2')]).toMatchObject({ error: true, message: PHOTO_MSG.removeFailed });
  expect(store.snapshot().photos?.[taskKey(day, task.id)]).toBeUndefined();
});

it('never lets a late upload or removal answer replace a newer week load', { meta: { guards: ['R391.29'] } }, async () => {
  const upload = deferred<{ photos: TaskPhoto[] }>();
  const get = vi.fn()
    .mockResolvedValueOnce(week([{ ...task, photos: [p1] }]))
    .mockResolvedValueOnce(week([{ ...task, photos: [p1, p2, p3] }]))
    .mockResolvedValueOnce(week([{ ...task, photos: [p1, p2, p3] }]));
  const store = createTodayStore({ get, put: async () => task, postPhoto: () => upload.promise, shrink: async () => photo1 }, day);
  store.show(day); await flush();
  const pick = store.photoActions(day, task).pick(fakeFile);
  await flush();
  store.leave(); store.show(day); await flush();
  expect(dayTasks(store.snapshot(), day)[0]?.photos).toEqual([p1, p2, p3]);
  upload.resolve({ photos: [p1, p2] }); await pick; await flush();
  expect(dayTasks(store.snapshot(), day)[0]?.photos).toEqual([p1, p2, p3]);
  expect(get).toHaveBeenCalledTimes(3);
});

it('names a refused removal and too_many_photos in notices on another day or view with 知道了', { meta: { guards: ['R391.30'] } }, async () => {
  const del = deferred<{ photos: TaskPhoto[] }>();
  const postPhoto = vi.fn().mockRejectedValueOnce(new TaskRequestError(409, 'too_many_photos'));
  const store = createTodayStore({ get: async () => week([{ ...task, photos: [p1] }]), put: async () => task, deletePhoto: () => del.promise, postPhoto, shrink: async () => photo1 }, day);
  store.show(day); await flush();
  const removing = store.photoActions(day, task).remove(p1.name);
  store.select(nextDay); await flush();
  del.reject(new TaskRequestError(500)); await removing;
  expect(unsavedItems(store.snapshot())).toMatchObject([{ kind: 'photo', canRetry: false, text: expect.stringContaining(PHOTO_MSG.removeFailed) }]);
  store.dismissPhoto(taskKey(day, task.id));
  expect(unsavedItems(store.snapshot())).toEqual([]);
  store.select(day); await flush();
  const full = store.photoActions(day, task).pick(fakeFile);
  store.setDayShown(false);
  await full;
  expect(unsavedItems(store.snapshot())).toMatchObject([{ kind: 'photo', canRetry: false, text: expect.stringContaining(PHOTO_MSG.tooMany) }]);
  store.dismissPhoto(taskKey(day, task.id));
  expect(unsavedItems(store.snapshot())).toEqual([]);
});

it('lets the user dismiss 这个任务这天已经没有了。 permanently', { meta: { guards: ['R391.31'] } }, async () => {
  const get = vi.fn().mockResolvedValueOnce(week([{ ...task, photos: [p1] }])).mockResolvedValue(week([]));
  const deletePhoto = vi.fn().mockRejectedValueOnce(new TaskRequestError(404, 'not_on_day'));
  const store = createTodayStore({ get, put: async () => task, deletePhoto }, day);
  store.show(day); await flush();
  await store.photoActions(day, task).remove(p1.name); await flush();
  const items = unsavedItems(store.snapshot());
  expect(items).toMatchObject([{ kind: 'photo', canRetry: false, text: expect.stringContaining(PHOTO_MSG.missing) }]);
  store.dismissPhoto(taskKey(day, task.id));
  expect(unsavedItems(store.snapshot())).toEqual([]);
  store.select(nextDay); store.select(day); await flush();
  expect(unsavedItems(store.snapshot())).toEqual([]);
  expect(store.snapshot().photos?.[taskKey(day, task.id)]).toBeUndefined();
});

it('ignores a stale failed week load instead of marking the week failed', { meta: { guards: ['R391.32'] } }, async () => {
  const first = deferred<Week>();
  const get = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValueOnce(week([task]));
  const store = createTodayStore({ get, put: async () => task }, day);
  store.show(day);
  store.refresh();
  await flush();
  first.reject(new TaskRequestError(500));
  await flush();
  expect(store.snapshot().weeks[day]?.load).toBe('ready');
});

it('invalidates a slow 检查这张 token on day roundtrip, view change, leaving, typing, card toggle and parent actions', { meta: { guards: ['R391.33'] } }, () => {
  const store = createTodayStore({ get: async () => week([task]), put: async () => task }, day) as ReturnType<typeof createTodayStore> & {
    checkToken: () => number; cancelCheck: () => void;
  };
  const checkChanged = (act: () => void) => {
    const before = store.checkToken();
    act();
    expect(store.checkToken()).not.toBe(before);
  };
  store.show(day);
  checkChanged(() => { store.select(nextDay); store.select(day); });
  checkChanged(() => { store.setDayShown(false); store.setDayShown(true); });
  checkChanged(() => store.leave());
  store.show(day);
  checkChanged(() => store.actions(day, task).type('note', '字'));
  checkChanged(() => store.cancelCheck());
});
