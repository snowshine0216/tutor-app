import type { Week } from './api';
import { mondayOf } from './days';
import { nextHeldPhotos, nextPhotoStates } from './photo-actions';
import { isPhotoBusy } from './photo-state';
import { hasUnsavableMinutes, type Entry } from './saving';
import { withPhotoWeek, type TodaySnapshot } from './store-state';
import { taskKey, type Entries } from './writes';

export type TaskRenameInfo = { oldId: string; newId: string; day: string; scope: 'day' | 'onward'; title?: string };

const renamedKey = (key: string, info: TaskRenameInfo) => {
  const slash = key.indexOf('/');
  if (slash < 0 || key.slice(slash + 1) !== info.oldId) return undefined;
  const keyDay = key.slice(0, slash);
  const hit = info.scope === 'day' ? keyDay === info.day : keyDay >= info.day;
  return hit ? `${keyDay}/${info.newId}` : undefined;
};

const shouldSkipRename = (value: unknown) =>
  typeof value === 'object' && value !== null && 'missing' in value && (value as { missing?: boolean }).missing === true;

const withTitle = <T,>(value: T, title?: string): T => (
  title !== undefined && typeof value === 'object' && value !== null && 'title' in value
    && typeof (value as { title?: unknown }).title === 'string' && (value as { title: string }).title !== title
    ? { ...value, title }
    : value
);

const remapRecordPair = <T,>(
  key: string, value: T, info: TaskRenameInfo, record: Readonly<Record<string, T>>,
): [string, T] => {
  const next = shouldSkipRename(value) ? undefined : renamedKey(key, info);
  if (!next || (next !== key && next in record)) return [key, value];
  return [next, withTitle(value, info.title)];
};

export const remapPhotoRecord = <T,>(
  record: Readonly<Record<string, T>> | undefined, info: TaskRenameInfo,
): Readonly<Record<string, T>> | undefined => {
  if (!record) return record;
  const entries = Object.entries(record);
  const mapped = entries.map(([key, value]) => remapRecordPair(key, value, info, record));
  const changed = mapped.some(([k, v], i) => k !== entries[i]![0] || v !== entries[i]![1]);
  return changed ? Object.fromEntries(mapped) : record;
};

const remapEntry = (k: string, e: Entry, info: TaskRenameInfo, entries: Entries): [string, Entry] => {
  const next = !e.sent && hasUnsavableMinutes(e) ? renamedKey(k, info) : undefined;
  if (!next || (next !== k && next in entries)) return [k, e];
  const title = info.title ?? e.base.title;
  if (next === k && title === e.base.title) return [k, e];
  return [next, { ...e, base: { ...e.base, id: info.newId, title } }];
};

export const remapUnsavableEntries = (entries: Entries, info: TaskRenameInfo): Entries => {
  const pairs = Object.entries(entries);
  const mapped = pairs.map(([k, e]) => remapEntry(k, e, info, entries));
  const changed = mapped.some(([k, e], i) => k !== pairs[i]![0] || e !== pairs[i]![1]);
  return changed ? Object.fromEntries(mapped) : entries;
};

export const recoveredEntries = (entries: Entries, data: Week): Entries => {
  const present = new Map(data.days.flatMap(({ day, tasks }) => tasks.map((t) => [taskKey(day, t.id), t] as const)));
  return Object.fromEntries(Object.entries(entries).flatMap(([key, entry]): [string, Entry][] => {
    const task = present.get(key);
    if (!task) return [[key, entry]];
    if (entry.status === 'gone') return [];
    const base = entry.base.title === task.title ? entry.base : { ...entry.base, title: task.title };
    const status = entry.status === 'gone-note' ? 'failed' : entry.status;
    return [[key, base === entry.base && status === entry.status ? entry : { ...entry, base, status }]];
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
