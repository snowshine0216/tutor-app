import type { Patch, Task, Week } from './api';
import type { PhotoStates } from './photo-state';
import type { GoneRecord, ParentNotice } from './unsaved';
import type { Entries } from './writes';

export type Load = 'loading' | 'ready' | 'failed';
export type WeekState = { load: Load; data?: Week; overlapsSave?: boolean };
export type TodaySnapshot = {
  day: string;
  today: string;
  entries: Entries;
  weeks: Readonly<Record<string, WeekState>>;
  epoch: number;
  visible: boolean;
  goneNotice?: string;
  lockedIds?: ReadonlySet<string>;
  photos?: PhotoStates;
  goneRecords?: readonly GoneRecord[];
  parentNotices?: readonly ParentNotice[];
};

export const stateBox = (day: string) => {
  const box: { state: TodaySnapshot } = { state: { day, today: day, entries: {}, weeks: {}, epoch: 0, visible: false } };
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
  days: data.days.map((row) => row.day !== day ? row : {
    ...row,
    tasks: row.tasks.map((old) => old.id === task.id ? mergeTask(old, task, sent) : old),
  }),
});
