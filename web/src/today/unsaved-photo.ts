import { mondayOf, shortDayLabel } from './days';
import { isPhotoBusy } from './photo-state';
import type { TodaySnapshot } from './store';

export type EditingTask = { day: string; id: string };
export type PhotoUnsavedItem = {
  kind: 'photo'; key: string; day: string; id: string; title: string;
  canRetry: boolean; busy?: boolean; retrying?: boolean; text: string;
};

const isPhotoTaskGone = (state: TodaySnapshot, key: string, day: string, id: string, missing?: boolean): boolean => {
  const status = state.entries[key]?.status;
  if (missing || status === 'gone' || status === 'gone-note') return true;
  const week = state.weeks[mondayOf(day)];
  if (!week?.data) return false;
  return !week.data.days.find((row) => row.day === day)?.tasks.some((item) => item.id === id);
};

const isPhotoTaskShown = (
  state: TodaySnapshot, key: string, day: string, id: string, editing?: EditingTask, hiddenIds?: ReadonlySet<string>,
): boolean => {
  if (state.dayShown === false || day !== state.day) return false;
  if ((editing?.day === day && editing.id === id) || hiddenIds?.has(id)) return false;
  const status = state.entries[key]?.status;
  if (status === 'gone' || status === 'gone-note') return false;
  const week = state.weeks[mondayOf(day)];
  return Boolean(week?.data?.days.find((row) => row.day === day)?.tasks.some((item) => item.id === id));
};

const errorText = (title: string, day: string, message: string) =>
  title ? `「${title}」${shortDayLabel(day)}：${message}` : `${shortDayLabel(day)}：${message}`;

const heldPhotoItem = (
  key: string, day: string, id: string, title: string, canRetry: boolean, busy: boolean, retrying: boolean,
): PhotoUnsavedItem => ({
  kind: 'photo', key, day, id, title, busy, retrying, canRetry,
  text: `「${title}」${shortDayLabel(day)}的照片还没保存。`,
});

const photoItem = (state: TodaySnapshot, key: string, editing?: EditingTask, hiddenIds?: ReadonlySet<string>): PhotoUnsavedItem[] => {
  const held = state.heldPhotos?.[key];
  const photoState = state.photos?.[key];
  const slash = key.indexOf('/');
  const day = key.slice(0, slash);
  const id = key.slice(slash + 1);
  const gone = isPhotoTaskGone(state, key, day, id, photoState?.missing);
  const shown = !gone && isPhotoTaskShown(state, key, day, id, editing, hiddenIds);
  const title = held?.title ?? photoState?.title ?? '';
  const busy = isPhotoBusy(photoState);
  if (held || photoState?.lost) {
    return shown ? [] : [heldPhotoItem(key, day, id, title, Boolean(held && !gone), busy, Boolean(held && photoState?.busy === 'saving'))];
  }
  if (!photoState?.error || !photoState.message || shown) return [];
  return [{ kind: 'photo', key, day, id, title, busy, canRetry: false, text: errorText(title, day, photoState.message) }];
};

export const photoUnsavedItems = (state: TodaySnapshot, editing?: EditingTask, hiddenIds?: ReadonlySet<string>): PhotoUnsavedItem[] => {
  const keys = [...new Set([...Object.keys(state.heldPhotos ?? {}), ...Object.keys(state.photos ?? {})])];
  return keys.flatMap((key) => photoItem(state, key, editing, hiddenIds));
};
