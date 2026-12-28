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
  set: (key: string, state?: TaskPhotoState) => void;
  settled: (key: string, day: string, id: string, photos: readonly TaskPhoto[]) => void;
  failed: (key: string, day: string, state: TaskPhotoState, reload: boolean) => void;
};

const errorOf = (error: unknown) => (
  error instanceof TaskRequestError ? { status: error.status, code: error.code } : { status: 0, code: undefined }
);

const upload = async (access: Access, key: string, day: string, id: string, photo: Photo) => {
  try {
    const send = access.api.postPhoto ?? postPhoto;
    const { photos } = await send(id, day, photo.base64, photo.mime);
    access.settled(key, day, id, photos);
  } catch (error) {
    const { status, code } = errorOf(error);
    const { message, reload, missing } = classifyUploadError(status, code);
    access.failed(key, day, { message, error: true, retry: reload ? undefined : photo, missing }, reload);
  }
};

const canStart = (access: Access, key: string, id: string) =>
  !access.blocked(id) && !isPhotoBusy(access.states()?.[key]);

const pick = async (access: Access, key: string, day: string, id: string, file: File) => {
  if (!canStart(access, key, id)) return;
  access.set(key, { busy: 'saving', message: PHOTO_MSG.saving });
  let photo: Photo;
  try { photo = await (access.api.shrink ?? shrinkPhoto)(file); }
  catch { access.set(key, { message: PHOTO_MSG.unreadable, error: true }); return; }
  await upload(access, key, day, id, photo);
};

const retry = async (access: Access, key: string, day: string, id: string) => {
  const photo = access.states()?.[key]?.retry;
  if (!photo || !canStart(access, key, id)) return;
  access.set(key, { busy: 'saving', message: PHOTO_MSG.saving });
  await upload(access, key, day, id, photo);
};

const remove = async (access: Access, key: string, day: string, id: string, name: string) => {
  if (!canStart(access, key, id)) return;
  access.set(key, { busy: 'removing', message: PHOTO_MSG.removing });
  try {
    const del = access.api.deletePhoto ?? deletePhoto;
    const { photos } = await del(id, day, name);
    access.settled(key, day, id, photos);
  } catch (error) {
    const { status, code } = errorOf(error);
    const { message, reload, missing } = classifyDeleteError(status, code);
    access.failed(key, day, { message, error: true, missing }, reload);
  }
};

export const createPhotoActions = (access: Access) => ({
  photoActions: (day: string, task: Task) => {
    const key = taskKey(day, task.id);
    return {
      pick: (file: File) => pick(access, key, day, task.id, file),
      retry: () => retry(access, key, day, task.id),
      remove: (name: string) => remove(access, key, day, task.id, name),
    };
  },
  setPhotoError: (day: string, id: string, message?: string) => {
    const key = taskKey(day, id);
    if (message) { access.set(key, { message, error: true }); return; }
    const current = access.states()?.[key];
    if (current && !isPhotoBusy(current) && !current.retry && !current.missing) access.set(key, undefined);
  },
});

export const nextPhotoStates = (states: PhotoStates | undefined, key: string, next?: TaskPhotoState): PhotoStates =>
  next ? { ...states, [key]: next } : omitPhotoKey(states, key);
