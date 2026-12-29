import { shrinkPhoto, type Photo } from '../photo';
import { deletePhoto, postPhoto, TaskRequestError, type Task, type TaskPhoto } from './api';
import {
  classifyDeleteError, classifyUploadError, isPhotoBusy, omitPhotoKey, PHOTO_MSG,
  type HeldPhoto, type HeldPhotos, type PhotoStates, type TaskPhotoState,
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
  held: () => HeldPhotos | undefined;
  blocked: (id: string) => boolean;
  gone: (key: string) => boolean;
  weekVersion?: (day: string) => number;
  onUserAction?: () => void;
  set: (key: string, state?: TaskPhotoState) => void;
  setCheckMessage: (key: string, message?: string) => void;
  settled: (key: string, day: string, id: string, photos: readonly TaskPhoto[], clearHeld: boolean, loadedAt?: number) => void;
  deleted: (key: string, day: string, id: string, name: string, loadedAt?: number) => void;
  failed: (key: string, day: string, state: TaskPhotoState | undefined, reload: boolean, hold?: HeldPhoto) => void;
  dismiss: (key: string) => void;
};

const errorOf = (error: unknown) => (
  error instanceof TaskRequestError ? { status: error.status, code: error.code } : { status: 0, code: undefined }
);

const upload = async (access: Access, key: string, day: string, id: string, title: string, photo: Photo, fromRetry: boolean) => {
  const loadedAt = access.weekVersion?.(day);
  try {
    const send = access.api.postPhoto ?? postPhoto;
    const { photos } = await send(id, day, photo.base64, photo.mime);
    access.settled(key, day, id, photos, fromRetry, loadedAt);
  } catch (error) {
    const { status, code } = errorOf(error);
    const { message, reload, missing } = classifyUploadError(status, code);
    if (!reload) {
      access.failed(key, day, undefined, false, { photo, message, title });
      return;
    }
    const lost = missing && !fromRetry ? true : undefined;
    access.failed(key, day, { message, error: true, missing, lost, title }, reload);
  }
};

const canStart = (access: Access, key: string, id: string) =>
  !access.blocked(id) && !access.gone(key) && !isPhotoBusy(access.states()?.[key]);

const pick = async (access: Access, key: string, day: string, id: string, title: string, file: File): Promise<boolean> => {
  if (!canStart(access, key, id) || access.held()?.[key]) return false;
  access.onUserAction?.();
  access.set(key, { busy: 'saving', message: PHOTO_MSG.saving });
  let photo: Photo;
  try { photo = await (access.api.shrink ?? shrinkPhoto)(file); }
  catch { access.set(key, { message: PHOTO_MSG.unreadable, error: true, title }); return true; }
  await upload(access, key, day, id, title, photo, false);
  return true;
};

const retry = async (access: Access, key: string, day: string, id: string, title: string): Promise<boolean> => {
  const held = access.held()?.[key];
  if (!held || !canStart(access, key, id)) return false;
  access.onUserAction?.();
  access.set(key, { busy: 'saving', message: PHOTO_MSG.saving });
  await upload(access, key, day, id, title || held.title, held.photo, true);
  return true;
};

const remove = async (access: Access, key: string, day: string, id: string, title: string, name: string): Promise<boolean> => {
  if (!canStart(access, key, id)) return false;
  access.onUserAction?.();
  access.set(key, { busy: 'removing', message: PHOTO_MSG.removing });
  const loadedAt = access.weekVersion?.(day);
  try {
    const del = access.api.deletePhoto ?? deletePhoto;
    const { photos } = await del(id, day, name);
    access.settled(key, day, id, photos, false, loadedAt);
  } catch (error) {
    const { status, code } = errorOf(error);
    const { deleted, message, reload, missing } = classifyDeleteError(status, code);
    if (deleted) { access.deleted(key, day, id, name, loadedAt); return true; }
    access.failed(key, day, { message, error: true, missing, title }, reload);
  }
  return true;
};

const dismissHeld = (access: Access, key: string) => {
  if (access.states()?.[key]?.busy === 'saving' && access.held()?.[key]) return;
  access.dismiss(key);
};

export const createPhotoActions = (access: Access) => ({
  photoActions: (day: string, task: Task) => {
    const key = taskKey(day, task.id);
    return {
      pick: (file: File) => pick(access, key, day, task.id, task.title, file),
      retry: () => retry(access, key, day, task.id, task.title),
      dismiss: () => dismissHeld(access, key),
      remove: (name: string) => remove(access, key, day, task.id, task.title, name),
    };
  },
  retryPhoto: (day: string, id: string) => {
    const key = taskKey(day, id);
    return retry(access, key, day, id, access.held()?.[key]?.title ?? '');
  },
  dismissPhoto: (key: string) => dismissHeld(access, key),
  setPhotoError: (day: string, id: string, message?: string) => access.setCheckMessage(taskKey(day, id), message),
});

export const nextPhotoStates = (states: PhotoStates | undefined, key: string, next?: TaskPhotoState): PhotoStates =>
  next ? { ...states, [key]: next } : omitPhotoKey(states, key);

export const nextHeldPhotos = (held: HeldPhotos | undefined, key: string, next?: HeldPhoto): HeldPhotos =>
  next ? { ...held, [key]: next } : Object.fromEntries(Object.entries(held ?? {}).filter(([k]) => k !== key));

export const nextMessages = (messages: Readonly<Record<string, string>> | undefined, key: string, message?: string) =>
  message ? { ...messages, [key]: message } : Object.fromEntries(Object.entries(messages ?? {}).filter(([k]) => k !== key));
