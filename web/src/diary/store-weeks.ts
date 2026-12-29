import { activeWeeks, markWeeksOld } from '../calendar/week-watch';
import { addDays, mondayOf } from '../today/days';
import type { DiaryRange } from './api';
import { hasWaitingDiary, type DiaryDayState } from './logic';
import type { DiarySnapshot } from './store';

export type WeekReq = { epoch: number };

const weekHasWaiting = (state: DiarySnapshot, week: string) =>
  Object.entries(state.entries).some(([day, entry]) => mondayOf(day) === week && hasWaitingDiary(entry));

export const diaryShowPatch = (s: DiarySnapshot, today: string, watched: ReadonlySet<string>) => {
  const day = s.day === s.today ? today : s.day;
  const active = activeWeeks(true, day, today, watched);
  return { visible: true, today, day, weeks: markWeeksOld(s.weeks, (week) => !active.has(week)) };
};

export const shouldLoadDiaryWeek = (
  s: DiarySnapshot, week: string, activeReq: boolean, forced: boolean,
) => {
  const loaded = s.weeks[week]?.load;
  if (forced) return !weekHasWaiting(s, week) || loaded === 'loading';
  return !activeReq && (!loaded || loaded === 'loading');
};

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
