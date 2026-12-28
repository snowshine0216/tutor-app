import { expect, it, vi } from 'vitest';
import { TaskRequestError, type Task, type TaskPhoto, type Week } from './api';
import { day, deferred, task } from './fixtures.test-helper';
import { buildRequest, formFor } from './form';
import { PHOTO_MSG } from './photo-state';
import { submitParentSave, type ParentFeedback, type ParentSaveAccess } from './parent-submit';
import { createTodayStore } from './store';
import { unsavedItems } from './unsaved';
import { dayTasks } from './view';
import { taskKey } from './writes';
import type { Photo } from '../photo';

const photo1: Photo = { base64: 'AAA=', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,AAA=' };
const out1: TaskPhoto = { name: 'p1.jpg', url: '/api/photos/p1.jpg' };
const fakeFile = new File(['x'], 'sheet.png', { type: 'image/png' });
const nextDay = '2026-12-29';
const week = (tasks: Task[] = [{ ...task, photos: [] }], date = day): Week => ({ days: [{ day: date, tasks }] });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const makeAccess = (store: ReturnType<typeof createTodayStore>) => {
  const feedback: ParentFeedback[] = [];
  const access: ParentSaveAccess = {
    running: { current: false }, revision: { current: 0 }, mounted: { current: true },
    setBusy: () => undefined, setFeedback: (f) => { feedback.push(f); }, close: () => undefined, store,
  };
  return { access, feedback };
};

const parentJob = (item: Task) => ({
  key: item.id, day, request: buildRequest({ ...formFor(day, item), title: '新名字', scope: 'day' }, day, item).request!,
  deleting: false, draft: formFor(day, item), task: item,
});

const assertBlocked = (send: ReturnType<typeof vi.fn>, feedback: ParentFeedback[]) => {
  expect(send).not.toHaveBeenCalled();
  expect(feedback.at(-1)).toEqual({ text: '先把没保存的内容保存好。', error: true });
};

it('blocks a parent edit when a waiting upload fails and when a photo is already held', { meta: { guards: ['R391.11'] } }, async () => {
  const upload = deferred<{ photos: TaskPhoto[] }>();
  const store = createTodayStore({ get: async () => week(), put: async () => task, postPhoto: () => upload.promise, shrink: async () => photo1 }, day);
  store.show(day); await flush();
  const pick = store.photoActions(day, task).pick(fakeFile);
  const first = makeAccess(store);
  const send = vi.fn(async () => ({ id: 'new-id' }));
  const edit1 = submitParentSave(first.access, parentJob(task), send);
  await flush();
  upload.reject(new TaskRequestError(500));
  await pick; await edit1;
  assertBlocked(send, first.feedback);
  expect(store.snapshot().photos?.[taskKey(day, task.id)]?.retry).toBe(photo1);
  const second = makeAccess(store);
  await submitParentSave(second.access, parentJob(task), send);
  assertBlocked(send, second.feedback);
});

const expectPhotoNotice = (store: ReturnType<typeof createTodayStore>, canRetry: boolean) =>
  expect(unsavedItems(store.snapshot())).toMatchObject([{
    kind: 'photo', text: `「${task.title}」12月28日的照片还没保存。`, canRetry,
  }]);

it('lists held photos on other days and missing tasks in unsaved notices', { meta: { guards: ['R391.12'] } }, async () => {
  const get = vi.fn().mockResolvedValueOnce(week()).mockResolvedValue(week([]));
  const postPhoto = vi.fn().mockRejectedValueOnce(new TaskRequestError(500));
  const store = createTodayStore({ get, put: async () => task, postPhoto, shrink: async () => photo1 }, day);
  store.show(day); await flush();
  await store.photoActions(day, task).pick(fakeFile);
  expect(unsavedItems(store.snapshot())).toEqual([]);
  store.select(nextDay); await flush();
  expectPhotoNotice(store, true);
  store.refresh(); await flush();
  expectPhotoNotice(store, false);
  store.select(day); await flush();
  expectPhotoNotice(store, false);
  store.dismissPhoto(taskKey(day, task.id));
  expect(unsavedItems(store.snapshot())).toEqual([]);
});

const verifyRetryWaits = async (
  store: ReturnType<typeof createTodayStore>, upload: ReturnType<typeof deferred<{ photos: TaskPhoto[] }>>, postPhoto: ReturnType<typeof vi.fn>,
) => {
  const retryRun = store.photoActions(day, task).retry();
  store.setPhotoError(day, task.id, '照片没有打开。请再试一次。');
  await store.photoActions(day, task).pick(fakeFile);
  expect(postPhoto).toHaveBeenCalledTimes(2);
  let waited = false;
  const waiting = store.waitForTask(task.id).then((ok) => { waited = true; return ok; });
  await flush();
  expect(waited).toBe(false);
  upload.resolve({ photos: [out1] });
  await retryRun;
  expect(await waiting).toBe(true);
};

it('keeps check messages beside photo state without dropping retry or running uploads', { meta: { guards: ['R391.13'] } }, async () => {
  const upload = deferred<{ photos: TaskPhoto[] }>();
  const postPhoto = vi.fn().mockRejectedValueOnce(new TaskRequestError(500)).mockReturnValueOnce(upload.promise);
  const store = createTodayStore({ get: async () => week(), put: async () => task, postPhoto, shrink: async () => photo1 }, day);
  store.show(day); await flush();
  await store.photoActions(day, task).pick(fakeFile);
  store.setPhotoError(day, task.id, '检查作业正在看另一张，等一下再来。');
  expect(store.snapshot().checkMessages?.[taskKey(day, task.id)]).toBe('检查作业正在看另一张，等一下再来。');
  expect(store.snapshot().photos?.[taskKey(day, task.id)]).toMatchObject({ retry: photo1, message: PHOTO_MSG.saveFailed, error: true });
  await verifyRetryWaits(store, upload, postPhoto);
});

it('treats 404 photo_not_found on delete as deleted and reloads the week without error', async () => {
  const get = vi.fn().mockResolvedValueOnce(week([{ ...task, photos: [out1] }])).mockResolvedValueOnce(week([{ ...task, photos: [] }]));
  const deletePhoto = vi.fn().mockRejectedValueOnce(new TaskRequestError(404, 'photo_not_found'));
  const store = createTodayStore({ get, put: async () => task, deletePhoto }, day);
  store.show(day); await flush();
  await store.photoActions(day, task).remove(out1.name);
  await flush();
  expect(get).toHaveBeenCalledTimes(2);
  expect(dayTasks(store.snapshot(), day)[0]?.photos).toEqual([]);
  expect(store.snapshot().photos?.[taskKey(day, task.id)]).toBeUndefined();
});

it('refuses picking a photo when the task entry is already gone or gone-note', { meta: { guards: ['R391.16'] } }, async () => {
  const put = vi.fn().mockRejectedValue(new TaskRequestError(404));
  const shrink = vi.fn().mockResolvedValue(photo1);
  const postPhoto = vi.fn().mockResolvedValue({ photos: [out1] });
  const store = createTodayStore({ get: async () => week([]), put, postPhoto, shrink }, day);
  store.show(day); await flush();
  store.actions(day, task).type('note', '写字');
  store.actions(day, task).flush('note');
  await flush();
  expect(store.snapshot().entries[taskKey(day, task.id)]?.status).toBe('gone-note');
  await store.photoActions(day, task).pick(fakeFile);
  expect(shrink).not.toHaveBeenCalled();
  expect(postPhoto).not.toHaveBeenCalled();
});
