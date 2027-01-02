import type { Patch, Task, TaskSection, Week } from './api';
import { mondayOf } from './days';
import type { HeldPhotos, PhotoStates } from './photo-state';
import type { GoneRecord, ParentNotice } from './unsaved';
import type { Entries } from './writes';

export type AffectedTask = { id: string; day: string; scope: 'day' | 'onward' };
type TaskRename = { oldId: string; newId: string; day: string; scope: 'day' | 'onward'; seq: number };

export type Load = 'loading' | 'ready' | 'failed';
export type WeekState = { load: Load; data?: Week; overlapsSave?: boolean };
export type TodaySnapshot = {
  day: string;
  today: string;
  entries: Entries;
  weeks: Readonly<Record<string, WeekState>>;
  epoch: number;
  visible: boolean; dayShown?: boolean; autoDay?: number;
  goneNotice?: string;
  lockedIds?: ReadonlySet<string>;
  lastRename?: TaskRename;
  photos?: PhotoStates;
  heldPhotos?: HeldPhotos;
  checkMessages?: Readonly<Record<string, string>>;
  goneRecords?: readonly GoneRecord[];
  parentNotices?: readonly ParentNotice[];
  savingNoticeKeys?: ReadonlySet<string>;
  savingNoticeTitles?: Readonly<Record<string, string>>;
  sections?: readonly TaskSection[];
  orderError?: string;
};

export const isDayShown = (
  state: Pick<TodaySnapshot, 'visible' | 'dayShown' | 'day'>,
  day = state.day,
) => state.visible && state.dayShown !== false && state.day === day;

export const stateBox = (day: string) => {
  const box: { state: TodaySnapshot } = {
    state: { day, today: day, entries: {}, weeks: {}, epoch: 0, visible: false, dayShown: true },
  };
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<TodaySnapshot>) => {
    box.state = { ...box.state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
  return { publish, subscribe, snapshot: () => box.state };
};

const mergeTask = (old: Task, task: Task, sent?: Patch): Task =>
  sent ? { ...old, ...sent } : { ...task, ...(old.photos !== undefined ? { photos: old.photos } : {}) };

export const updateWeek = (data: Week, day: string, task: Task, sent?: Patch): Week => ({
  ...data,
  days: data.days.map((row) => row.day !== day ? row : {
    ...row,
    tasks: row.tasks.map((old) => old.id === task.id ? mergeTask(old, task, sent) : old),
  }),
});

export const withoutTask = (data: Week, affected: AffectedTask): Week => ({
  ...data,
  days: data.days.map((row) => {
    const changed = affected.scope === 'day' ? row.day === affected.day : row.day >= affected.day;
    return changed ? { ...row, tasks: row.tasks.filter((task) => task.id !== affected.id) } : row;
  }),
});

export const withPhotoWeek = (state: TodaySnapshot, day: string, map: (data: Week) => Week) => {
  const week = mondayOf(day);
  const view = state.weeks[week];
  return view?.data ? { ...state.weeks, [week]: { ...view, data: map(view.data) } } : state.weeks;
};
