import { shrinkPhoto, type Photo } from '../photo';
import { deletePhoto, postPhoto, TaskRequestError, type Task, type TaskPhoto } from './api';
import {
  classifyDeleteError, classifyUploadError, isPhotoBusy, omitPhotoKey, PHOTO_MSG,
  type PhotoStates, type TaskPhotoState,
} from './photo-state';
import { taskKey } from './writes';

export type PhotoApi = {
  postPhoto?: typeof postPhoto;
  deletePhoto?: typeof deletePhoto;
  shrink?: typeof shrinkPhoto;
};

type Access = {
  api: PhotoApi;
  states: () => PhotoStates | undefined;
  blocked: (id: string) => boolean;
  gone: (key: string) => boolean;
  set: (key: string, state?: TaskPhotoState) => void;
  setCheckMessage: (key: string, message?: string) => void;
  settled: (key: string, day: string, id: string, photos: readonly TaskPhoto[]) => void;
  deleted: (key: string, day: string, id: string, name: string) => void;
  failed: (key: string, day: string, state: TaskPhotoState, reload: boolean) => void;
};

const errorOf = (error: unknown) => (
  error instanceof TaskRequestError ? { status: error.status, code: error.code } : { status: 0, code: undefined }
);

const upload = async (access: Access, key: string, day: string, id: string, title: string, photo: Photo) => {
  try {
    const send = access.api.postPhoto ?? postPhoto;
    const { photos } = await send(id, day, photo.base64, photo.mime);
    access.settled(key, day, id, photos);
  } catch (error) {
    const { status, code } = errorOf(error);
    const { message, reload, missing } = classifyUploadError(status, code);
    access.failed(key, day, { message, error: true, retry: reload ? undefined : photo, missing, lost: missing ? true : undefined, title }, reload);
  }
};

const canStart = (access: Access, key: string, id: string) =>
  !access.blocked(id) && !access.gone(key) && !isPhotoBusy(access.states()?.[key]);

const pick = async (access: Access, key: string, day: string, id: string, title: string, file: File) => {
  if (!canStart(access, key, id)) return;
  access.set(key, { busy: 'saving', message: PHOTO_MSG.saving });
  let photo: Photo;
  try { photo = await (access.api.shrink ?? shrinkPhoto)(file); }
  catch { access.set(key, { message: PHOTO_MSG.unreadable, error: true, title }); return; }
  await upload(access, key, day, id, title, photo);
};

const retry = async (access: Access, key: string, day: string, id: string, title: string) => {
  const prev = access.states()?.[key];
  const photo = prev?.retry;
  if (!photo || !canStart(access, key, id)) return;
  access.set(key, { busy: 'saving', message: PHOTO_MSG.saving });
  await upload(access, key, day, id, title || prev?.title || '', photo);
};

const remove = async (access: Access, key: string, day: string, id: string, title: string, name: string) => {
  if (!canStart(access, key, id)) return;
  access.set(key, { busy: 'removing', message: PHOTO_MSG.removing });
  try {
    const del = access.api.deletePhoto ?? deletePhoto;
    const { photos } = await del(id, day, name);
    access.settled(key, day, id, photos);
  } catch (error) {
    const { status, code } = errorOf(error);
    const { deleted, message, reload, missing } = classifyDeleteError(status, code);
    if (deleted) { access.deleted(key, day, id, name); return; }
    access.failed(key, day, { message, error: true, missing, title }, reload);
  }
};

export const createPhotoActions = (access: Access) => ({
  photoActions: (day: string, task: Task) => {
    const key = taskKey(day, task.id);
    return {
      pick: (file: File) => pick(access, key, day, task.id, task.title, file),
      retry: () => retry(access, key, day, task.id, task.title),
      remove: (name: string) => remove(access, key, day, task.id, task.title, name),
    };
  },
  retryPhoto: (day: string, id: string) => {
    const key = taskKey(day, id);
    return retry(access, key, day, id, access.states()?.[key]?.title ?? '');
  },
  dismissPhoto: (key: string) => access.set(key, undefined),
  setPhotoError: (day: string, id: string, message?: string) => access.setCheckMessage(taskKey(day, id), message),
});

export const nextPhotoStates = (states: PhotoStates | undefined, key: string, next?: TaskPhotoState): PhotoStates =>
  next ? { ...states, [key]: next } : omitPhotoKey(states, key);

export const nextMessages = (messages: Readonly<Record<string, string>> | undefined, key: string, message?: string) =>
  message ? { ...messages, [key]: message } : Object.fromEntries(Object.entries(messages ?? {}).filter(([k]) => k !== key));
