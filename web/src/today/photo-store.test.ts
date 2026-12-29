import { expect, it, vi } from 'vitest';
import { TaskRequestError, type Task, type TaskPhoto, type Week } from './api';
import { day, deferred, task } from './fixtures.test-helper';
import { PHOTO_MSG } from './photo-state';
import { createTodayStore, type TodaySnapshot } from './store';
import { dayTasks, missingPhotoNotice } from './view';
import { taskKey } from './writes';
import type { Photo } from '../photo';

const photo1: Photo = { base64: 'AAA=', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,AAA=' };
const photo2: Photo = { base64: 'BBB=', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,BBB=' };
const out1: TaskPhoto = { name: 'p1.jpg', url: '/api/photos/p1.jpg' };
const week = (entry: Task = { ...task, photos: [] }, date = day): Week => ({ days: [{ day: date, tasks: [entry] }] });
const fakeFile = new File(['x'], 'sheet.png', { type: 'image/png' });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const photoState = (snap: TodaySnapshot, date = day) => snap.photos?.[taskKey(date, task.id)];
const makeStore = (api: Parameters<typeof createTodayStore>[0]) => createTodayStore(api, day);

const startPick = (store: ReturnType<typeof makeStore>, date: string) => {
  const first = store.photoActions(date, task).pick(fakeFile);
  expect(photoState(store.snapshot(), date)).toEqual({ busy: 'saving', message: PHOTO_MSG.saving });
  void store.photoActions(date, task).pick(fakeFile);
  return first;
};

it('shrinks then uploads, shows saving message, blocks duplicate pick, and works before done on past/future days', async () => {
  const shrink = deferred<Photo>();
  const upload = deferred<{ photos: TaskPhoto[] }>();
  const postPhoto = vi.fn().mockReturnValue(upload.promise);
  const shrinkFn = vi.fn().mockReturnValue(shrink.promise);
  const past = '2026-12-20';
  const store = makeStore({ get: async () => week({ ...task, done: false, photos: [] }, past), put: async () => task, postPhoto, shrink: shrinkFn });
  store.show(day); store.select(past); await flush();
  const first = startPick(store, past);
  expect(shrinkFn).toHaveBeenCalledTimes(1);
  shrink.resolve(photo1); await flush();
  expect(postPhoto).toHaveBeenCalledExactlyOnceWith(task.id, past, photo1.base64, photo1.mime);
  upload.resolve({ photos: [out1] }); await first;
  expect(photoState(store.snapshot(), past)).toBeUndefined();
  expect(dayTasks(store.snapshot(), past)[0]?.photos).toEqual([out1]);
});

const failAndReturn = async (store: ReturnType<typeof makeStore>) => {
  store.show(day); await flush();
  await store.photoActions(day, task).pick(fakeFile);
  store.select('2026-12-29'); store.leave(); store.show(day); store.select(day);
  expect(store.snapshot().heldPhotos?.[taskKey(day, task.id)]).toMatchObject({ message: PHOTO_MSG.saveFailed, photo: photo1 });
};

it('keeps failure messages and chosen photo in the store across day and tab switches for retry', { meta: { guards: ['R391.5'] } }, async () => {
  const postPhoto = vi.fn().mockRejectedValueOnce(new TaskRequestError(500)).mockResolvedValueOnce({ photos: [out1] });
  const shrinkFn = vi.fn().mockResolvedValue(photo1);
  const store = makeStore({ get: async () => week(), put: async () => task, postPhoto, shrink: shrinkFn });
  await failAndReturn(store);
  await store.photoActions(day, task).retry();
  expect(shrinkFn).toHaveBeenCalledTimes(1);
  expect(postPhoto).toHaveBeenCalledTimes(2);
  expect(photoState(store.snapshot())).toBeUndefined();
  expect(dayTasks(store.snapshot(), day)[0]?.photos).toEqual([out1]);
});

const setupFailures = async () => {
  const get = vi.fn().mockResolvedValue(week());
  const shrinkFn = vi.fn().mockRejectedValueOnce(new Error('decode')).mockResolvedValue(photo2);
  const postPhoto = vi.fn().mockRejectedValueOnce(new TaskRequestError(409, 'not_on_day')).mockRejectedValueOnce(new TaskRequestError(409, 'too_many_photos'));
  const deletePhoto = vi.fn().mockRejectedValueOnce(new TaskRequestError(500));
  const store = makeStore({ get, put: async () => task, postPhoto, deletePhoto, shrink: shrinkFn });
  store.show(day); await flush();
  return { get, store, pa: store.photoActions(day, task) };
};

it('handles unreadable file, missing task, too_many_photos and failed removal', async () => {
  const { get, store, pa } = await setupFailures();
  await pa.pick(fakeFile);
  expect(photoState(store.snapshot())).toMatchObject({ error: true, message: PHOTO_MSG.unreadable });
  expect(store.snapshot().heldPhotos?.[taskKey(day, task.id)]).toBeUndefined();
  get.mockResolvedValueOnce({ days: [{ day, tasks: [] }] });
  await pa.pick(fakeFile); await flush();
  expect(photoState(store.snapshot())).toMatchObject({ error: true, message: PHOTO_MSG.missing, missing: true });
  expect(missingPhotoNotice(store.snapshot(), day)).toBe(PHOTO_MSG.missing);
  get.mockResolvedValueOnce(week());
  await pa.pick(fakeFile);
  expect(photoState(store.snapshot())).toMatchObject({ error: true, message: PHOTO_MSG.tooMany, missing: false });
  await pa.remove(out1.name);
  expect(photoState(store.snapshot())).toMatchObject({ error: true, message: PHOTO_MSG.removeFailed });
});

const setupEpochRace = () => {
  const staleGet = deferred<Week>();
  const upload = deferred<{ photos: TaskPhoto[] }>();
  const get = vi.fn().mockResolvedValueOnce(week({ ...task, photos: [] })).mockResolvedValueOnce(week({ ...task, photos: [] }))
    .mockReturnValueOnce(staleGet.promise).mockResolvedValue(week({ ...task, photos: [out1] }));
  return { staleGet, upload, get, store: makeStore({ get, put: async () => task, postPhoto: () => upload.promise, shrink: async () => photo1 }) };
};

it('replaces only photos without touching pending text/done/time/difficulty, and keeps epoch ordering', { meta: { guards: ['R391.6'] } }, async () => {
  const { staleGet, upload, get, store } = setupEpochRace();
  store.show(day); await flush();
  store.select('2027-01-04'); store.select(day);
  const pick = store.photoActions(day, task).pick(fakeFile);
  await flush(); upload.resolve({ photos: [out1] }); await pick;
  staleGet.resolve(week({ ...task, photos: [] })); await flush();
  expect(get).toHaveBeenCalledTimes(4);
  expect(dayTasks(store.snapshot(), day)[0]?.photos).toEqual([out1]);
  const row = store.actions(day, task);
  row.set({ done: true, minutes: 15, difficulty: 'easy' }); row.type('note', '还没保存');
  await store.photoActions(day, task).pick(fakeFile);
  expect(dayTasks(store.snapshot(), day)[0]).toMatchObject({ done: true, minutes: 15, difficulty: 'easy', note: '还没保存', photos: [out1] });
});

it('does not let a delayed PUT answer revert newer photos', { meta: { guards: ['R391.7'] } }, async () => {
  const put = deferred<Task>();
  const postPhoto = vi.fn().mockResolvedValue({ photos: [out1] });
  const get = vi.fn().mockResolvedValue(week({ ...task, photos: [] }));
  const store = makeStore({ get, put: () => put.promise, postPhoto, shrink: async () => photo1 });
  store.show(day); await flush();
  store.actions(day, task).set({ done: true });
  await store.photoActions(day, task).pick(fakeFile);
  put.resolve({ ...task, done: true, photos: [] }); await flush();
  expect(dayTasks(store.snapshot(), day)[0]?.photos).toEqual([out1]);
});

const verifyWait = async (store: ReturnType<typeof makeStore>, upload: ReturnType<typeof deferred<{ photos: TaskPhoto[] }>>) => {
  const uploading = store.photoActions(day, task).pick(fakeFile);
  const state = { waited: false };
  const waiting = store.waitForTask(task.id).then((ok) => { state.waited = true; return ok; });
  await flush(); expect(state.waited).toBe(false);
  upload.resolve({ photos: [out1] }); await uploading;
  await expect(waiting).resolves.toBe(true);
};

it('respects lockedIds for photos and makes waitForTask wait for a running upload', { meta: { guards: ['R391.8'] } }, async () => {
  const upload = deferred<{ photos: TaskPhoto[] }>();
  const postPhoto = vi.fn().mockReturnValue(upload.promise);
  const deletePhoto = vi.fn().mockResolvedValue({ photos: [] });
  const store = makeStore({ get: async () => week(), put: async () => task, postPhoto, deletePhoto, shrink: async () => photo1 });
  store.show(day); await flush();
  const release = store.lockTask(task.id);
  await store.photoActions(day, task).pick(fakeFile);
  await store.photoActions(day, task).remove(out1.name);
  expect(postPhoto).not.toHaveBeenCalled(); expect(deletePhoto).not.toHaveBeenCalled();
  release?.();
  await verifyWait(store, upload);
});
