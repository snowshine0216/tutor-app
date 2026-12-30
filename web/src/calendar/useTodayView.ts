import { useLayoutEffect } from 'react';
import type { useDiary } from '../diary/useDiary';
import { useKept } from '../keep';
import type { ParentTasks } from '../today/useParentTasks';
import type { useToday } from '../today/useToday';
import { rangeDays, shiftByZoom, weeksForDays, type CalendarZoom } from './dates';
import { rangeLoadStatus } from './totals';

type View = ReturnType<typeof useToday>;
type DiaryView = ReturnType<typeof useDiary>;

const useWatchedWeeks = (store: View['store'], diaryStore: DiaryView['store'], zoom: CalendarZoom, day: string) => {
  const key = zoom === 'day' ? '' : weeksForDays(rangeDays(day, zoom)).join(',');
  useLayoutEffect(() => {
    const weeks = key ? key.split(',') : [];
    store.watchWeeks(weeks);
    diaryStore.watchWeeks(weeks);
  }, [store, diaryStore, key]);
};

const retryWeeks = (view: View, diary: DiaryView, load: ReturnType<typeof rangeLoadStatus>) => {
  load.failedTaskWeeks.forEach((w) => view.store.retryWeek(w));
  load.failedDiaryWeeks.forEach((w) => diary.store.retryWeek(w));
};

const syncZoomEffects = (store: View['store'], diaryStore: DiaryView['store'], zoom: CalendarZoom, day: string) => {
  useWatchedWeeks(store, diaryStore, zoom, day);
  useLayoutEffect(() => { store.setDayShown(zoom === 'day'); }, [store, zoom]);
};

export const useTodayView = (view: View, diary: DiaryView, parent: ParentTasks) => {
  const [zoom, setZoom] = useKept<CalendarZoom>('today-zoom', 'day');
  const { day } = view.state;
  syncZoomEffects(view.store, diary.store, zoom, day);
  const load = rangeLoadStatus(rangeDays(day, zoom), view.state, diary.state);
  const changeDay = (date: string) => { view.store.cancelCheck(); if (date !== day) parent.leaveDay(date); view.store.select(date); diary.store.select(date); };
  return {
    zoom, load, showDay: () => { if (zoom !== 'day') view.store.cancelCheck(); setZoom('day'); },
    onSelectDay: (date: string) => { changeDay(date); setZoom('day'); },
    onZoom: (next: CalendarZoom) => {
      if (next !== zoom) view.store.cancelCheck();
      if (zoom === 'day' && next !== 'day') { view.store.closeEditors(); diary.store.flush(day, true); }
      setZoom(next);
    },
    onShift: (delta: -1 | 1) => changeDay(shiftByZoom(day, zoom, delta)),
    onRetry: () => retryWeeks(view, diary, load),
  };
};
