import type { Week } from './api';
import { mondayOf } from './days';
import { nextHeldPhotos, nextPhotoStates } from './photo-actions';
import { isPhotoBusy } from './photo-state';
import { hasUnsavableMinutes, type Entry } from './saving';
import { withPhotoWeek, type TodaySnapshot } from './store-state';
import type { Entries } from './writes';

export type TaskRenameInfo = { oldId: string; newId: string; day: string; scope: 'day' | 'onward' };

const renamedKey = (key: string, info: TaskRenameInfo) => {
  const slash = key.indexOf('/');
  if (slash < 0 || key.slice(slash + 1) !== info.oldId) return undefined;
  const keyDay = key.slice(0, slash);
  const hit = info.scope === 'day' ? keyDay === info.day : keyDay >= info.day;
  return hit ? `${keyDay}/${info.newId}` : undefined;
};

const shouldSkipRename = (value: unknown) =>
  typeof value === 'object' && value !== null && 'missing' in value && (value as { missing?: boolean }).missing === true;

export const remapPhotoRecord = <T,>(
  record: Readonly<Record<string, T>> | undefined, info: TaskRenameInfo,
): Readonly<Record<string, T>> | undefined => {
  if (!record) return record;
  const entries = Object.entries(record);
  if (!entries.some(([key, value]) => !shouldSkipRename(value) && renamedKey(key, info) !== undefined)) return record;
  const out: Record<string, T> = {};
  for (const [key, value] of entries) {
    const next = shouldSkipRename(value) ? undefined : renamedKey(key, info);
    if (!next) { out[key] = value; continue; }
    if (!(next in record)) out[next] = value;
  }
  return out;
};

export const remapUnsavableEntries = (entries: Entries, info: TaskRenameInfo): Entries => {
  const pairs = Object.entries(entries);
  const canMove = (k: string, e: Entry) => !e.sent && hasUnsavableMinutes(e) && renamedKey(k, info) !== undefined;
  if (!pairs.some(([k, e]) => canMove(k, e))) return entries;
  return Object.fromEntries(pairs.map(([k, e]): [string, Entry] => {
    const next = canMove(k, e) ? renamedKey(k, info) : undefined;
    return next && !(next in entries) ? [next, { ...e, base: { ...e.base, id: info.newId } }] : [k, e];
  }));
};

export const dismissPhotoState = (state: TodaySnapshot, key: string): Partial<TodaySnapshot> | undefined => {
  const op = state.photos?.[key];
  if (state.heldPhotos?.[key]) {
    return {
      heldPhotos: nextHeldPhotos(state.heldPhotos, key),
      photos: op?.lost && !isPhotoBusy(op) ? nextPhotoStates(state.photos, key) : state.photos,
    };
  }
  if (op && !isPhotoBusy(op)) return { photos: nextPhotoStates(state.photos, key) };
  return undefined;
};

export const clearCheckMessagesMatching = (
  messages: Readonly<Record<string, string>> | undefined, target: string,
): Readonly<Record<string, string>> | undefined => {
  if (!messages) return undefined;
  const entries = Object.entries(messages);
  const kept = entries.filter(([, value]) => value !== target);
  return kept.length === entries.length ? undefined : Object.fromEntries(kept);
};

export const nextPhotoWeeks = (
  state: TodaySnapshot, day: string, map: (data: Week) => Week, stale: boolean, wanted: boolean,
) => {
  if (!stale) return withPhotoWeek(state, day, map);
  const week = mondayOf(day);
  const view = state.weeks[week];
  if (wanted || !view) return state.weeks;
  return { ...state.weeks, [week]: { ...view, load: 'loading' as const } };
};
