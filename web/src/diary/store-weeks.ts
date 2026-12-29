import { addDays, mondayOf } from '../today/days';
import type { DiaryRange } from './api';
import { hasWaitingDiary, type DiaryDayState } from './logic';
import type { DiarySnapshot } from './store';

export type WeekReq = { epoch: number };

export const weekHasWaiting = (state: DiarySnapshot, week: string) =>
  Object.entries(state.entries).some(([day, entry]) => mondayOf(day) === week && hasWaitingDiary(entry));

export const mergeLoadedWeek = (entries: Readonly<Record<string, DiaryDayState>>, data: DiaryRange) =>
  data.days.reduce<Record<string, DiaryDayState>>((acc, row) => {
    const existing = acc[row.day];
    if (existing && hasWaitingDiary(existing)) return acc;
    return {
      ...acc,
      [row.day]: {
        text: row.text, serverText: row.text, version: row.version, dirty: false, composing: false,
        status: existing?.status === 'saved' ? 'saved' : 'idle', mergedNotice: false,
      },
    };
  }, { ...entries });

export const makeDiaryBox = (first: string) => {
  let state: DiarySnapshot = { day: first, today: first, entries: {}, weeks: {}, visible: false, epoch: 0 };
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<DiarySnapshot>) => {
    state = { ...state, ...patch };
    listeners.forEach((fn) => fn());
  };
  const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  };
  return { get: () => state, publish, subscribe };
};

export const weekEndOf = (week: string) => addDays(week, 6);
