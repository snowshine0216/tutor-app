import { useEffect, type Dispatch, type SetStateAction } from 'react';
import type { Task } from '../today/api';
import { useKept } from '../keep';
import { useTutor } from '../tutor';
import { Calendar } from '../today/Calendar';
import { mondayOf } from '../today/days';
import { TaskCard } from '../today/TaskCard';
import { TaskSection } from '../today/TaskSection';
import { useToday } from '../today/useToday';
import { activeTasks, dayTasks, todayLine } from '../today/view';
import { taskKey } from '../today/writes';
import '../today/today.css';

const useTodayBubble = (text: string | undefined) => {
  const { say, clearBubble } = useTutor();
  useEffect(() => {
    if (text === undefined) return;
    say(text);
    return () => clearBubble(text);
  }, [text, say, clearBubble]);
};

type View = ReturnType<typeof useToday>;

type Expanded = Readonly<Record<string, boolean>>;
type Expand = Dispatch<SetStateAction<Expanded>>;

const renderTask = ({ state, store }: View, expanded: Expanded, expand: Expand, task: Task) => {
  const key = taskKey(state.day, task.id);
  const entry = state.entries[key];
  const open = expanded[key] ?? entry?.status === 'gone-note';
  const write = store.actions(state.day, task);
  const toggle = () => { if (open) write.close(); expand((prev) => ({ ...prev, [key]: !open })); };
  const set: typeof write.set = (patch) => {
    if (patch.done) expand((prev) => ({ ...prev, [key]: true }));
    write.set(patch);
  };
  return <TaskCard key={key} task={task} entry={entry} open={open} actions={{ ...write, toggle, set }} />;
};

const Tasks = (view: View) => {
  const [expanded, expand] = useKept<Expanded>('today-details', {});
  const { day, today, entries, weeks } = view.state;
  const tasks = dayTasks(view.state, day);
  const gone = Object.values(entries).some((entry) => entry.day === day && entry.status === 'gone');
  return <TaskSection isToday={day === today} tasks={activeTasks(view.state, day, tasks)} gone={gone}
    load={weeks[mondayOf(day)]?.load ?? 'loading'} retry={view.store.retryLoad}>
    {tasks.map((task) => renderTask(view, expanded, expand, task))}
  </TaskSection>;
};

export const Today = () => {
  const { state, store } = useToday();
  const { day, today, weeks } = state;
  useTodayBubble(weeks[mondayOf(today)]?.data && todayLine(activeTasks(state, today)));
  return <div className="today-page">
    <Calendar day={day} today={today} read={(date) => activeTasks(state, date)} select={store.select} />
    <Tasks state={state} store={store} />
  </div>;
};
