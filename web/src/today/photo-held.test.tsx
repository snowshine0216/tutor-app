import { expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Photo } from '../photo';
import { TaskRequestError, type Task, type TaskPhoto, type Week } from './api';
import { day, deferred } from './fixtures.test-helper';
import { isPhotoBusy, PHOTO_MSG } from './photo-state';
import { createTodayStore } from './store';
import { TaskCard } from './TaskCard';
import { TaskPhotos } from './TaskPhotos';
import { UnsavedNotice } from './UnsavedNotice';
import { unsavedItems } from './unsaved';
import { taskKey } from './writes';

const noop = () => undefined;
const baseActions = { toggle: noop, set: noop, type: noop, compose: noop, flush: noop, close: noop, retry: noop };
const photoHandlers = { pick: noop, retry: noop, dismiss: noop, remove: noop, check: noop };
const baseTask: Task = {
  id: 't1', title: '口算', subject: 'math', detail: '', repeat: 'daily',
  weekdays: [], startDay: day, endDay: null, done: false, minutes: null, difficulty: null, note: '',
  photos: [{ name: 'old.jpg', url: '/x' }],
};
const key = taskKey(day, baseTask.id);
const nextDay = '2026-12-29';
const week = (tasks: Task[] = [baseTask]): Week => ({ days: [{ day, tasks }] });
const photoA: Photo = { base64: 'A.jpg', mime: 'image/jpeg', dataUrl: '' };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const heldJson = (store: ReturnType<typeof createTodayStore>) => {
  const snap = store.snapshot() as Record<string, unknown>;
  return JSON.stringify({ held: snap.heldPhotos, photos: snap.photos, notices: unsavedItems(store.snapshot()).length });
};

type DeleteFn = (id: string, day: string, name: string) => Promise<{ photos: TaskPhoto[] }>;

const setupWithHeldA = async (deletePhoto: DeleteFn) => {
  const net = { up: false };
  const shrink = vi.fn(async (f: File) => ({ base64: f.name, mime: 'image/jpeg', dataUrl: '' }));
  const postPhoto = vi.fn(async (_i: string, _d: string, image: string) => {
    if (!net.up) throw new TaskRequestError(500);
    return { photos: [{ name: image, url: '/x' }] };
  });
  const store = createTodayStore({ get: async () => week(), put: async () => baseTask, postPhoto, deletePhoto, shrink }, day);
  store.show(day); await flush();
  await store.photoActions(day, baseTask).pick(new File(['x'], 'A.jpg'));
  return { net, shrink, postPhoto, store };
};

it('a second pick keeps the first waiting photo and is refused by the store', { meta: { guards: ['R391.18'] } }, async () => {
  const { net, shrink, postPhoto, store } = await setupWithHeldA(vi.fn(async () => ({ photos: [] })));
  expect(heldJson(store)).toContain('A.jpg');
  net.up = true;
  await store.photoActions(day, baseTask).pick(new File(['x'], 'B.jpg'));
  expect(shrink).toHaveBeenCalledTimes(1);
  expect(postPhoto).toHaveBeenCalledTimes(1);
  expect(heldJson(store)).toContain('A.jpg');
  expect(heldJson(store)).toContain(PHOTO_MSG.saveFailed);
});

const assertDeleteOutcomeKeepsA = async (label: string, fn: () => Promise<{ photos: TaskPhoto[] }>, expectedMsg?: string) => {
  const gate = deferred<{ photos: TaskPhoto[] }>();
  const deletePhoto = vi.fn().mockReturnValueOnce(gate.promise);
  const { store } = await setupWithHeldA(deletePhoto);
  const removing = store.photoActions(day, baseTask).remove('old.jpg');
  expect(isPhotoBusy(store.snapshot().photos?.[key]), `${label}: busy while removing`).toBe(true);
  expect(heldJson(store), `${label}: held while removing`).toContain('A.jpg');
  fn().then(gate.resolve, gate.reject);
  await removing;
  expect(heldJson(store), `${label}: held after remove`).toContain('A.jpg');
  expect(heldJson(store), `${label}: saveFailed after remove`).toContain(PHOTO_MSG.saveFailed);
  if (expectedMsg) expect(store.snapshot().photos?.[key]?.message, `${label}: message`).toBe(expectedMsg);
};

it('deleting another photo keeps the waiting photo through every outcome and reports failure beside it', { meta: { guards: ['R391.19'] } }, async () => {
  await assertDeleteOutcomeKeepsA('done', async () => ({ photos: [] }));
  await assertDeleteOutcomeKeepsA('failed', async () => { throw new TaskRequestError(500); }, PHOTO_MSG.removeFailed);
  await assertDeleteOutcomeKeepsA('already-gone', async () => { throw new TaskRequestError(404, 'photo_not_found'); });
  await assertDeleteOutcomeKeepsA('task-missing', async () => { throw new TaskRequestError(404, 'not_on_day'); }, PHOTO_MSG.missing);
});

const makeRetryStore = async (upload: ReturnType<typeof deferred<{ photos: TaskPhoto[] }>>) => {
  const postPhoto = vi.fn()
    .mockRejectedValueOnce(new TaskRequestError(500))
    .mockRejectedValueOnce(new TaskRequestError(409, 'too_many_photos'))
    .mockRejectedValueOnce(new TaskRequestError(404, 'not_on_day'))
    .mockReturnValueOnce(upload.promise);
  const store = createTodayStore({
    get: async () => week(), put: async () => baseTask, postPhoto, shrink: async () => photoA,
    deletePhoto: async () => { throw new TaskRequestError(500); },
  }, day);
  store.show(day); await flush();
  await store.photoActions(day, baseTask).pick(new File(['x'], 'A.jpg'));
  return store;
};

it('only a working retry or 不要了 clears the waiting photo', { meta: { guards: ['R391.20'] } }, async () => {
  const upload = deferred<{ photos: TaskPhoto[] }>();
  const store = await makeRetryStore(upload);
  await store.photoActions(day, baseTask).retry();
  expect(heldJson(store)).toContain('A.jpg');
  expect(store.snapshot().photos?.[key]?.message).toBe(PHOTO_MSG.tooMany);
  await store.photoActions(day, baseTask).retry();
  expect(heldJson(store)).toContain('A.jpg');
  expect(store.snapshot().photos?.[key]?.missing).toBe(true);
  const retrying = store.photoActions(day, baseTask).retry();
  store.dismissPhoto(key);
  expect(heldJson(store)).toContain('A.jpg');
  upload.resolve({ photos: [{ name: 'A.jpg', url: '/x' }] });
  await retrying;
  expect(heldJson(store)).not.toContain('A.jpg');
});

it('keeps an in-flight delete busy when 不要了 drops the waiting photo', { meta: { guards: ['R391.21'] } }, async () => {
  const gate = deferred<{ photos: TaskPhoto[] }>();
  const { store } = await setupWithHeldA(vi.fn().mockReturnValueOnce(gate.promise));
  const removing = store.photoActions(day, baseTask).remove('old.jpg');
  store.dismissPhoto(key);
  expect(heldJson(store)).not.toContain('A.jpg');
  expect(isPhotoBusy(store.snapshot().photos?.[key])).toBe(true);
  gate.resolve({ photos: [] });
  await removing;
  expect(isPhotoBusy(store.snapshot().photos?.[key])).toBe(false);
});

const renderHeldCard = (state?: { busy?: 'saving' | 'removing'; message?: string; error?: boolean; missing?: boolean }) =>
  renderToStaticMarkup(<TaskPhotos task={baseTask} controls={{
    state,
    held: { photo: photoA, message: PHOTO_MSG.saveFailed, title: baseTask.title },
    actions: photoHandlers,
  }} />);

const assertCardStates = () => {
  const waitingHtml = renderHeldCard();
  expect(waitingHtml).toContain(PHOTO_MSG.saveFailed);
  expect(waitingHtml).toContain('再试一次');
  expect(waitingHtml).toContain('不要了');
  expect(waitingHtml.match(/<input[^>]*type="file"[^>]*disabled=""/g)?.length).toBe(2);
  const removingHtml = renderHeldCard({ busy: 'removing', message: PHOTO_MSG.removing });
  expect(removingHtml).toContain(PHOTO_MSG.removing);
  expect(removingHtml).toMatch(/<button[^>]*disabled=""[^>]*>再试一次<\/button>/);
  expect(removingHtml).toMatch(/<button[^>]*>不要了<\/button>/);
  const failedDelHtml = renderHeldCard({ error: true, message: PHOTO_MSG.removeFailed });
  expect(failedDelHtml).toContain(PHOTO_MSG.saveFailed);
  expect(failedDelHtml).toContain(PHOTO_MSG.removeFailed);
};

const assertClosedAndNotice = () => {
  const closedHtml = renderToStaticMarkup(<TaskCard task={baseTask} actions={baseActions} open={false} photo={{
    state: { error: true, message: PHOTO_MSG.removeFailed },
    held: { photo: photoA, message: PHOTO_MSG.saveFailed, title: baseTask.title },
    actions: photoHandlers,
  }} />);
  expect(closedHtml).toContain(PHOTO_MSG.saveFailed);
  expect(closedHtml).toContain(PHOTO_MSG.removeFailed);
  const noticeHtml = renderToStaticMarkup(<UnsavedNotice items={[{
    kind: 'photo', key, day, id: baseTask.id, title: baseTask.title, canRetry: true, text: '「口算」12月28日的照片还没保存。',
  }]} handlers={{
    openParent: noop, dismissParent: noop, dismissGone: noop, dismissGoneNote: noop,
    retryEntry: noop, viewEntry: noop, retryPhoto: noop, dismissPhoto: noop, openDisabled: false,
  }} />);
  expect(noticeHtml).toContain('再试一次');
  expect(noticeHtml).toContain('不要了');
  expect(nextDay).toBe('2026-12-29');
};

it('disables pick while waiting, disables 再试一次 while deleting, and shows 不要了 on card and other-day notice', { meta: { guards: ['R391.22'] } }, () => {
  assertCardStates();
  assertClosedAndNotice();
});
