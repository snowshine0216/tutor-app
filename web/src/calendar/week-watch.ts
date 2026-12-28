import { mondayOf } from '../today/days';

export const bumpWeek = (epochs: Map<string, number>, week: string) => {
  epochs.set(week, (epochs.get(week) ?? 0) + 1);
};

export const weekEpochOf = (epochs: ReadonlyMap<string, number>, week: string) =>
  epochs.get(week) ?? 0;

export const activeWeeks = (
  visible: boolean, day: string, today: string, watched: ReadonlySet<string>,
) => (visible ? new Set([mondayOf(day), mondayOf(today), ...watched]) : new Set<string>());
