import { useLayoutEffect, useRef } from 'react';
import type { TaskSection } from '../today/api';
import { dayLabel, monthDay, weekdayIndex, weekdayNames } from '../today/days';
import type { Load } from '../today/store';
import { doneCount } from '../today/view';
import {
  calendarTitle, monthKey, rangeDays, ZOOM_LABEL, ZOOMS, zoomStep, type CalendarZoom,
} from './dates';
import { computeTotals, dayAriaLabel, formatTotals, orderWeekTasks, shouldFocusHeading, type DayInfo, type RangeStatus } from './totals';
import './calendar.css';

type Props = {
  day: string;
  today: string;
  zoom: CalendarZoom;
  info: (day: string) => DayInfo;
  loadStatus: RangeStatus;
  weekStatus: (day: string) => Load;
  onZoom: (zoom: CalendarZoom) => void;
  onShift: (delta: -1 | 1) => void;
  onSelectDay: (day: string) => void;
  onRetry: () => void;
  sections?: readonly TaskSection[];
};

type CellProps = {
  data: DayInfo;
  today: string;
  selected: boolean;
  out: boolean;
  load: Load;
  onSelect: () => void;
};

const statusLabel = (load: Load) => (load === 'failed' ? '没有加载出来' : '正在加载');
const cellAria = (data: DayInfo, load: Load) =>
  load === 'ready' ? dayAriaLabel(data) : `${dayLabel(data.day)}，${statusLabel(load)}`;

const cellCountText = (count: number, total: number, future: boolean) =>
  future ? `${total} 项` : `${count}/${total}`;

const DayStripCell = ({ data, today, selected, load, onSelect }: CellProps) => {
  const count = doneCount(data.tasks);
  const total = data.tasks.length;
  const future = data.day > today;
  const ready = load === 'ready';
  const full = ready && !future && total > 0 && count === total;
  return <button type="button" className="today-day" aria-label={cellAria(data, load)}
    aria-current={data.day === today ? 'date' : undefined} aria-pressed={selected} onClick={onSelect}>
    <small>{weekdayNames[weekdayIndex(data.day)]}</small>
    <b>{monthDay(data.day)}</b>
    {ready && (total > 0 || data.hasDiary) && <small className={full ? 'today-full' : undefined}>
      {total > 0 ? cellCountText(count, total, future) : '·'}{data.hasDiary ? ' 📔' : ''}
    </small>}
  </button>;
};

const TaskLines = ({ tasks, sections }: { tasks: DayInfo['tasks']; sections?: readonly TaskSection[] }) => <>
  {orderWeekTasks(tasks, sections).map((task) => (
    <span key={task.id} className={`cal-line${task.done ? ' cal-line-done' : ''}`}>
      {task.done ? '✓' : '○'} {task.title}
    </span>
  ))}
</>;

const WeekCell = ({ data, today, load, onSelect, sections }: CellProps & { sections?: readonly TaskSection[] }) => {
  const count = doneCount(data.tasks);
  const total = data.tasks.length;
  const full = data.day <= today && total > 0 && count === total;
  const ready = load === 'ready';
  return <button type="button" className="today-day" aria-label={cellAria(data, load)}
    aria-current={data.day === today ? 'date' : undefined} onClick={onSelect}>
    <b>{weekdayNames[weekdayIndex(data.day)]} {monthDay(data.day)}</b>
    <small className={ready && full ? 'today-full' : undefined}>
      {!ready ? '·' : total > 0 ? cellCountText(count, total, data.day > today) : '没有任务'}
    </small>
    {ready && <TaskLines tasks={data.tasks} sections={sections} />}
    {ready && data.hasDiary && <span className="cal-di">📔 {data.diaryText}</span>}
  </button>;
};

const MonthCell = ({ data, today, out, load, onSelect }: CellProps) => {
  const count = doneCount(data.tasks);
  const total = data.tasks.length;
  const future = data.day > today;
  const full = !future && total > 0 && count === total;
  const ready = load === 'ready';
  const showBar = ready && total > 0 && !future;
  return <button type="button" className={`today-day${out ? ' cal-out' : ''}`}
    aria-label={cellAria(data, load)}
    aria-current={data.day === today ? 'date' : undefined} onClick={onSelect}>
    <b>{monthDay(data.day)}</b>
    {showBar && <span className="cal-bar"><i style={{ width: `${(100 * count) / total}%` }} /></span>}
    <small className={ready && full ? 'today-full' : undefined}>
      {!ready ? '·' : total > 0 ? cellCountText(count, total, future) : ''}
      {ready && data.hasDiary ? ' 📔' : ''}
    </small>
  </button>;
};

const ZoomControls = ({ zoom, onZoom }: Pick<Props, 'zoom' | 'onZoom'>) => (
  <div className="cal-zoom">
    <button type="button" className="today-button cal-sq" aria-label="缩小：看更多天"
      disabled={zoom === 'month'} onClick={() => onZoom(zoomStep(zoom, -1))}>－</button>
    <div className="cal-seg" role="group" aria-label="日历大小">
      {ZOOMS.map((z) => (
        <button key={z} type="button" aria-pressed={zoom === z} onClick={() => onZoom(z)}>{ZOOM_LABEL[z]}</button>
      ))}
    </div>
    <button type="button" className="today-button cal-sq" aria-label="放大：看一天"
      disabled={zoom === 'day'} onClick={() => onZoom(zoomStep(zoom, 1))}>＋</button>
  </div>
);

const CalendarFooter = ({ status, totals, onRetry }: {
  status: RangeStatus; totals: string; onRetry: () => void;
}) => {
  if (status === 'loading') return <p className="cal-sum" role="status">正在加载…</p>;
  if (status === 'failed') {
    return <div className="today-row cal-sum">
      <p role="status">有几天没加载好。</p>
      <button type="button" className="today-button" onClick={onRetry}>再试一次</button>
    </div>;
  }
  return <>
    <p className="cal-sum">{totals}</p>
    <p className="cal-note">点一天，看那天的任务和日记。</p>
  </>;
};

const GridCell = (props: CellProps & { zoom: CalendarZoom; sections?: readonly TaskSection[] }) => {
  if (props.zoom === 'week') return <WeekCell {...props} />;
  if (props.zoom === 'month') return <MonthCell {...props} />;
  return <DayStripCell {...props} />;
};

const GRID_CLASS: Record<CalendarZoom, string> = { day: 'today-strip', week: 'cal-week', month: 'cal-month' };

const ShiftControls = ({ day, today, zoom, onShift, onSelectDay }: Pick<Props, 'day' | 'today' | 'zoom' | 'onShift' | 'onSelectDay'>) => (
  <div className="today-row today-day-controls">
    <button type="button" className="today-button" onClick={() => onShift(-1)}>‹ 前一{zoom === 'day' ? '天' : ZOOM_LABEL[zoom]}</button>
    <button type="button" className="today-button" onClick={() => onShift(1)}>后一{zoom === 'day' ? '天' : ZOOM_LABEL[zoom]} ›</button>
    {day !== today && <button type="button" className="today-button today-primary" onClick={() => onSelectDay(today)}>回到今天</button>}
  </div>
);

const CalendarGrid = (props: Props & { days: string[] }) => (
  <div className={GRID_CLASS[props.zoom]}>
    {props.zoom === 'month' && weekdayNames.map((w) => <span key={w} className="cal-wd">{w}</span>)}
    {props.days.map((date) => (
      <GridCell key={date} zoom={props.zoom} data={props.info(date)} today={props.today}
        selected={props.zoom === 'day' && date === props.day}
        out={props.zoom === 'month' && monthKey(date) !== monthKey(props.day)}
        load={props.weekStatus(date)} sections={props.sections} onSelect={() => props.onSelectDay(date)} />
    ))}
  </div>
);

const useCalendarHeadingFocus = (zoom: CalendarZoom, onZoom: Props['onZoom'], onSelectDay: Props['onSelectDay']) => {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusPending = useRef(false);
  useLayoutEffect(() => {
    if (!focusPending.current) return;
    focusPending.current = false;
    headingRef.current?.focus();
  }, [zoom]);
  const handleZoom = (next: CalendarZoom) => {
    if (shouldFocusHeading(zoom, next, 'zoom')) focusPending.current = true;
    onZoom(next);
  };
  const handleSelectDay = (date: string) => {
    if (shouldFocusHeading(zoom, 'day', 'select')) focusPending.current = true;
    onSelectDay(date);
  };
  return { headingRef, handleZoom, handleSelectDay };
};

export const CalendarCard = (props: Props) => {
  const { day, today, zoom, info, loadStatus, onZoom, onShift, onSelectDay, onRetry } = props;
  const { headingRef, handleZoom, handleSelectDay } = useCalendarHeadingFocus(zoom, onZoom, onSelectDay);
  const days = rangeDays(day, zoom);
  const summary = zoom !== 'day' && loadStatus === 'ready'
    ? formatTotals(computeTotals(days, today, zoom, day, info)) : '';
  return <section className="today-panel" aria-label="日历">
    <div className="cal-head">
      <h2 ref={headingRef} tabIndex={-1}>{calendarTitle(day, today, zoom, days)}</h2>
      <ZoomControls zoom={zoom} onZoom={handleZoom} />
    </div>
    <ShiftControls day={day} today={today} zoom={zoom} onShift={onShift} onSelectDay={handleSelectDay} />
    <CalendarGrid {...props} onSelectDay={handleSelectDay} days={days} />
    {zoom !== 'day' && <CalendarFooter status={loadStatus} totals={summary} onRetry={onRetry} />}
  </section>;
};
