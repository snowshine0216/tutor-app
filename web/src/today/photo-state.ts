import type { Photo } from '../photo';
import type { TaskPhoto, Week } from './api';

export const MAX_TASK_PHOTOS = 6;
export const PHOTO_MSG = {
  saving: '正在保存照片…',
  removing: '正在删除照片…',
  saveFailed: '照片没保存。',
  unreadable: '这张照片打不开，换一张试试。',
  missing: '这个任务这天已经没有了。',
  tooMany: '最多放 6 张。',
  removeFailed: '没有删掉。请再试一次。',
} as const;

export type HeldPhoto = {
  photo: Photo;
  message: string;
  title: string;
};
export type HeldPhotos = Readonly<Record<string, HeldPhoto>>;

export type TaskPhotoState = {
  busy?: 'saving' | 'removing';
  message?: string;
  error?: boolean;
  missing?: boolean;
  lost?: boolean;
  title?: string;
};
export type PhotoStates = Readonly<Record<string, TaskPhotoState>>;

export const isPhotoBusy = (state?: TaskPhotoState) =>
  state?.busy === 'saving' || state?.busy === 'removing';

export const isTaskPhotoBusy = (states: PhotoStates | undefined, id: string) =>
  Object.entries(states ?? {}).some(([key, state]) => key.endsWith(`/${id}`) && isPhotoBusy(state));

export const isTaskPhotoHeld = (held: HeldPhotos | undefined, id: string) =>
  Object.keys(held ?? {}).some((key) => key.endsWith(`/${id}`));

export const classifyUploadError = (status: number, code?: string) => {
  if (status === 404 || (status === 409 && code === 'not_on_day')) {
    return { message: PHOTO_MSG.missing, reload: true, missing: true };
  }
  if (status === 409 && code === 'too_many_photos') {
    return { message: PHOTO_MSG.tooMany, reload: true, missing: false };
  }
  return { message: PHOTO_MSG.saveFailed, reload: false, missing: false };
};

export const classifyDeleteError = (status: number, code?: string) => {
  if (status === 404 && code === 'photo_not_found') {
    return { deleted: true, message: undefined, reload: true, missing: false };
  }
  if (status === 404 || (status === 409 && code === 'not_on_day')) {
    return { deleted: false, message: PHOTO_MSG.missing, reload: true, missing: true };
  }
  return { deleted: false, message: PHOTO_MSG.removeFailed, reload: false, missing: false };
};

export const withTaskPhotos = (data: Week, day: string, id: string, photos: readonly TaskPhoto[]): Week => ({
  days: data.days.map((row) => row.day !== day ? row : {
    ...row,
    tasks: row.tasks.map((old) => old.id === id ? { ...old, photos } : old),
  }),
});

export const withoutTaskPhoto = (data: Week, day: string, id: string, name: string): Week => ({
  days: data.days.map((row) => row.day !== day ? row : {
    ...row,
    tasks: row.tasks.map((old) => old.id === id
      ? { ...old, photos: (old.photos ?? []).filter((photo) => photo.name !== name) }
      : old),
  }),
});

export const omitPhotoKey = (states: PhotoStates | undefined, key: string): PhotoStates =>
  Object.fromEntries(Object.entries(states ?? {}).filter(([k]) => k !== key));
