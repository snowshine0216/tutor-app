import { mondayOf } from '../today/days';

export const bumpWeek = (epochs: Map<string, number>, week: string) => {
  epochs.set(week, (epochs.get(week) ?? 0) + 1);
};

export const weekEpochOf = (epochs: ReadonlyMap<string, number>, week: string) =>
  epochs.get(week) ?? 0;

export const activeWeeks = (
  visible: boolean, day: string, today: string, watched: ReadonlySet<string>,
) => (visible ? new Set([mondayOf(day), mondayOf(today), ...watched]) : new Set<string>());

export const enteringWeeks = (prev: ReadonlySet<string>, next: ReadonlySet<string>): Set<string> =>
  new Set([...next].filter((week) => !prev.has(week)));

export const isAffectedWeek = (week: string, affected?: { day: string; scope: 'day' | 'onward' }) =>
  !affected || (affected.scope === 'day' ? week === mondayOf(affected.day) : week >= mondayOf(affected.day));

export const markWeeksOld = <T extends { load: 'loading' | 'ready' | 'failed' }>(
  weeks: Readonly<Record<string, T>>,
  shouldMark: (week: string) => boolean,
  transform?: (week: string, view: T) => T,
): Record<string, T> => Object.fromEntries(Object.entries(weeks).map(([week, view]) => {
  if (!shouldMark(week)) return [week, view];
  const next = transform ? transform(week, view) : view;
  return [week, { ...next, load: 'loading' as const }];
}));
