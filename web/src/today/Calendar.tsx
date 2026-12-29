import type { Task } from './api';
import { addDays, dayLabel, monthDay, weekdayIndex, weekdayNames, weekOf } from './days';
import { doneCount } from './view';

type Props = { day: string; today: string; read: (day: string) => Task[]; select: (day: string) => void };

const Cell = ({ day, today, selected, tasks, select }: {
  day: string; today: string; selected: boolean; tasks: Task[]; select: () => void;
}) => {
  const count = doneCount(tasks);
  const progress = `${count}/${tasks.length}`;
  const future = day > today;
  return <button type="button" className="today-day" aria-label={`${dayLabel(day)}，任务 ${progress}`}
    aria-current={day === today ? 'date' : undefined} aria-pressed={selected} onClick={select}>
    <small>{weekdayNames[weekdayIndex(day)]}</small>
    <b>{monthDay(day)}</b>
    {tasks.length > 0 && <small className={!future && count === tasks.length ? 'today-full' : undefined}>
      {future ? `${tasks.length} 项` : progress}
    </small>}
  </button>;
};

export const Calendar = ({ day, today, read, select }: Props) => (
  <section className="today-panel" aria-label="日历">
    <h2>{day === today && '今天 · '}{dayLabel(day)}</h2>
    <div className="today-row today-day-controls">
      <button type="button" className="today-button" onClick={() => select(addDays(day, -1))}>‹ 前一天</button>
      <button type="button" className="today-button" onClick={() => select(addDays(day, 1))}>后一天 ›</button>
      {day !== today && <button type="button" className="today-button today-primary" onClick={() => select(today)}>回到今天</button>}
    </div>
    <div className="today-strip">
      {weekOf(day).map((date) =>
        <Cell key={date} day={date} today={today} selected={date === day} tasks={read(date)} select={() => select(date)} />)}
    </div>
  </section>
);
