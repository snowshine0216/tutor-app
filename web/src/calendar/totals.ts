import { groupTasksForDay } from '@tutor/shared';
import type { DiaryDayState } from '../diary/logic';
import type { DiarySnapshot } from '../diary/store';
import type { Task, TaskSection } from '../today/api';
import { dayLabel, mondayOf } from '../today/days';
import type { Load, TodaySnapshot } from '../today/store-state';
import { activeTasks, doneCount } from '../today/view';
import { countedDays, weeksForDays, type CalendarZoom } from './dates';

export const orderWeekTasks = (tasks: readonly Task[], sections: readonly TaskSection[] = []): Task[] => {
  const normalized = tasks.map((t) => ({ ...t, sectionId: t.sectionId ?? null, manualOrder: t.manualOrder ?? null }));
  const { todo, custom, done } = groupTasksForDay(normalized, sections);
  return [...todo.tasks, ...custom.flatMap((g) => g.tasks), ...done.tasks];
};

export type DayInfo = { day: string; tasks: readonly Task[]; hasDiary: boolean; diaryText: string };
export type RangeStatus = Load;
type RangeLoad = { status: RangeStatus; failedTaskWeeks: string[]; failedDiaryWeeks: string[] };
type Totals = { done: number; total: number; minutes: number; diaryDays: number; future: boolean };

const diaryTextOf = (entry: DiaryDayState | undefined) => entry?.text.trim() ?? '';

export const dayInfoFor = (
  todayState: TodaySnapshot, diaryState: DiarySnapshot, day: string,
): DayInfo => {
  const entry = diaryState.entries[day];
  const diaryText = diaryTextOf(entry);
  return {
    day,
    tasks: activeTasks(todayState, day),
    hasDiary: diaryText.length > 0,
    diaryText,
  };
};

export const weekLoadFor = (
  todayState: TodaySnapshot, diaryState: DiarySnapshot, day: string,
): Load => {
  const week = mondayOf(day);
  const taskLoad = todayState.weeks[week]?.load ?? 'loading';
  const diaryLoad = diaryState.weeks[week]?.load ?? 'loading';
  if (taskLoad === 'failed' || diaryLoad === 'failed') return 'failed';
  return taskLoad === 'ready' && diaryLoad === 'ready' ? 'ready' : 'loading';
};

export const rangeLoadStatus = (
  days: readonly string[], todayState: TodaySnapshot, diaryState: DiarySnapshot,
): RangeLoad => {
  const weeks = weeksForDays(days);
  const failedTaskWeeks = weeks.filter((w) => todayState.weeks[w]?.load === 'failed');
  const failedDiaryWeeks = weeks.filter((w) => diaryState.weeks[w]?.load === 'failed');
  if (failedTaskWeeks.length || failedDiaryWeeks.length) {
    return { status: 'failed', failedTaskWeeks, failedDiaryWeeks };
  }
  const allReady = weeks.every(
    (w) => todayState.weeks[w]?.load === 'ready' && diaryState.weeks[w]?.load === 'ready',
  );
  return { status: allReady ? 'ready' : 'loading', failedTaskWeeks: [], failedDiaryWeeks: [] };
};

export const computeTotals = (
  days: readonly string[], today: string, zoom: CalendarZoom, anchorDay: string,
  read: (day: string) => DayInfo,
): Totals => {
  const counted = countedDays(days, today, zoom, anchorDay);
  if (!counted.length) return { done: 0, total: 0, minutes: 0, diaryDays: 0, future: true };
  return counted.reduce<Totals>((acc, day) => {
    const info = read(day);
    const mins = info.tasks.reduce((sum, task) => sum + (task.minutes ?? 0), 0);
    return {
      done: acc.done + doneCount(info.tasks),
      total: acc.total + info.tasks.length,
      minutes: acc.minutes + mins,
      diaryDays: acc.diaryDays + Number(info.hasDiary),
      future: false,
    };
  }, { done: 0, total: 0, minutes: 0, diaryDays: 0, future: false });
};

export const formatTotals = (totals: Totals) => {
  if (totals.future) return '还没到呢。';
  const hours = Math.floor(totals.minutes / 60);
  const mins = totals.minutes % 60;
  return `到今天为止：完成 ${totals.done}/${totals.total} 项 · 一共用了 ${hours} 小时 ${mins} 分 · 写了 ${totals.diaryDays} 天日记`;
};

export const dayAriaLabel = (info: DayInfo) =>
  `${dayLabel(info.day)}，任务 ${doneCount(info.tasks)}/${info.tasks.length}${info.hasDiary ? '，有日记' : ''}`;

export const shouldFocusHeading = (
  from: CalendarZoom, to: CalendarZoom, cause: 'select' | 'zoom',
) => (cause === 'select' ? from !== 'day' && to === 'day' : (from === 'week' && (to === 'day' || to === 'month')));
