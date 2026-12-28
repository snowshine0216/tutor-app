import { useEffect, useLayoutEffect, type Dispatch, type SetStateAction } from 'react';
import type { Task } from '../today/api';
import { useKept } from '../keep';
import { useTutor } from '../tutor';
import { CalendarCard } from '../calendar/CalendarCard';
import { CalendarNotices } from '../calendar/CalendarNotices';
import { rangeDays, shiftByZoom, weeksForDays, type CalendarZoom } from '../calendar/dates';
import { dayInfoFor, rangeLoadStatus, weekLoadFor } from '../calendar/totals';
import { mondayOf } from '../today/days';
import { addTaskButtonId, canEditTask, editTaskButtonId, returnFocusId } from '../today/parent-review';
import { ParentForm } from '../today/ParentForm';
import { useParentTasks, type ParentTasks } from '../today/useParentTasks';
import { TaskCard } from '../today/TaskCard';
import { TaskSection } from '../today/TaskSection';
import { usePhotoCheck } from '../today/usePhotoCheck';
import { UnsavedNotice } from '../today/UnsavedNotice';
import { unsavedItems } from '../today/unsaved';
import type { TodaySnapshot } from '../today/store';
import { useToday } from '../today/useToday';
import { DiarySection } from '../diary/DiarySection';
import { useDiary } from '../diary/useDiary';
import { DiaryVoice, DictationProvider } from '../dictation/useDictation';
import { activeTasks, dayTasks, missingPhotoNotice, todayLine } from '../today/view';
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

const renderTask = ({ state, store }: View, expanded: Expanded, expand: Expand, task: Task, parent: ParentTasks, check: ReturnType<typeof usePhotoCheck>) => {
  const key = taskKey(state.day, task.id);
  if (parent.editor?.day === state.day && parent.editor.task?.id === task.id) {
    return <ParentForm key={parent.editor.openId} day={state.day} task={parent.editor.task} parent={parent} />;
  }
  const entry = state.entries[key];
  const open = expanded[key] ?? entry?.status === 'gone-note';
  const write = store.actions(state.day, task);
  const toggle = () => { if (open) write.close(); expand((prev) => ({ ...prev, [key]: !open })); };
  const set: typeof write.set = (patch) => {
    if (patch.done) expand((prev) => ({ ...prev, [key]: true }));
    write.set(patch);
  };
  const edit = parent.enabled && entry?.status !== 'gone-note' ? editControl(state, task, parent) : undefined;
  const photo = { state: state.photos?.[key], checking: check.checking, actions: { ...store.photoActions(state.day, task), check: (p: { name: string; url: string }) => void check.open(state.day, task.id, p) } };
  return <TaskCard key={key} task={task} entry={entry} open={open} photo={photo} actions={{ ...write, toggle, set }} locked={state.lockedIds?.has(task.id)}
    edit={edit} />;
};

const editControl = (state: TodaySnapshot, task: Task, parent: ParentTasks) => ({
  id: editTaskButtonId(state.day, task.id),
  disabled: parent.busy || !canEditTask(state.weeks[mondayOf(state.day)]?.load),
  open: () => parent.open(state.day, task),
});

const useReturnFocus = (state: TodaySnapshot, parent: ParentTasks) => {
  useLayoutEffect(() => {
    if (!parent.focusReturn || parent.busy) return;
    const { day, weeks } = state;
    const id = returnFocusId(parent.focusReturn, day, weeks[mondayOf(day)]?.load, activeTasks(state, day));
    if (!id) return;
    const button = document.getElementById(id);
    if (!button || button.matches(':disabled')) return;
    button.focus();
    parent.clearFocus();
  }, [state, parent]);
};

const ParentTools = ({ day, parent }: { day: string; parent: ParentTasks }) => (
  <>
    {parent.enabled && <div className="today-parent-tools">
      <button type="button" className="today-button today-primary" id={addTaskButtonId} disabled={parent.busy}
        onClick={() => parent.open(day)}>＋ 添加任务</button>
    </div>}
    {parent.editor?.day === day && !parent.editor.task && <ParentForm key={parent.editor.openId} day={day} parent={parent} />}
    {!parent.editor && <p className="today-parent-status" role="status">{parent.feedback?.text}</p>}
  </>
);

const unsavedHandlers = ({ state, store }: View, parent: ParentTasks, expand: Expand, showDay: () => void) => ({
  openParent: (notice: Parameters<ParentTasks['openNotice']>[0]) => { showDay(); store.select(notice.day); parent.openNotice(notice); },
  dismissParent: store.dismissParentNotice,
  dismissGone: store.dismissGoneRecord,
  retryEntry: (entry: { day: string; base: Task }) => store.actions(entry.day, entry.base).retry(),
  viewEntry: (entry: { day: string; base: Task }) => {
    if (entry.day !== state.day) parent.reset();
    showDay();
    store.select(entry.day);
    expand((prev) => ({ ...prev, [taskKey(entry.day, entry.base.id)]: true }));
  },
  openDisabled: parent.dirty || parent.busy,
  lockedIds: state.lockedIds,
});

const Tasks = ({ view, parent, expand }: { view: View; parent: ParentTasks; expand: Expand }) => {
  const [expanded] = useKept<Expanded>('today-details', {});
  const check = usePhotoCheck(view.store);
  const { day, today, goneNotice, weeks } = view.state;
  const missingPhoto = missingPhotoNotice(view.state, day);
  const tasks = dayTasks(view.state, day);
  const editing = parent.editor?.day === day ? parent.editor.task : undefined;
  const rows = editing && !tasks.some((task) => task.id === editing.id) ? [...tasks, editing] : tasks;
  const toggle = <button type="button" className="today-button" aria-pressed={parent.enabled}
    disabled={parent.busy} onClick={parent.toggle}>{parent.enabled ? '改好了' : '家长：添加和修改'}</button>;
  const banner = <UnsavedNotice items={unsavedItems(view.state)} handlers={unsavedHandlers(view, parent, expand, () => undefined)} />;
  return <TaskSection isToday={day === today} tasks={activeTasks(view.state, day, tasks)} gone={goneNotice === day}
    banner={banner} controls={toggle} load={weeks[mondayOf(day)]?.load ?? 'loading'} retry={view.store.retryLoad}>
    <ParentTools day={day} parent={parent} />
    {missingPhoto && <p className="today-save-status today-save-failed" role="status">{missingPhoto}</p>}
    {rows.map((task) => renderTask(view, expanded, expand, task, parent, check))}
  </TaskSection>;
};

const useWatchedWeeks = (store: View['store'], diary: ReturnType<typeof useDiary>, zoom: CalendarZoom, day: string) => {
  const key = zoom === 'day' ? '' : weeksForDays(rangeDays(day, zoom)).join(',');
  useLayoutEffect(() => {
    const weeks = key ? key.split(',') : [];
    store.watchWeeks(weeks);
    diary.store.watchWeeks(weeks);
  }, [store, diary.store, key]);
};

const useTodayView = (view: View, diary: ReturnType<typeof useDiary>, parent: ParentTasks) => {
  const [zoom, setZoom] = useKept<CalendarZoom>('today-zoom', 'day');
  const { day } = view.state;
  useWatchedWeeks(view.store, diary, zoom, day);
  const load = rangeLoadStatus(rangeDays(day, zoom), view.state, diary.state);
  const changeDay = (date: string) => { if (date !== day) parent.reset(); view.store.select(date); diary.store.select(date); };
  const onSelectDay = (date: string) => { changeDay(date); setZoom('day'); };
  const onZoom = (next: CalendarZoom) => {
    if (zoom === 'day' && next !== 'day') { view.store.closeEditors(); diary.store.flush(day); }
    setZoom(next);
  };
  const onShift = (delta: -1 | 1) => changeDay(shiftByZoom(day, zoom, delta));
  const onRetry = () => {
    load.failedTaskWeeks.forEach((w) => view.store.retryWeek(w));
    load.failedDiaryWeeks.forEach((w) => diary.store.retryWeek(w));
  };
  return { zoom, setZoom, load, onSelectDay, onZoom, onShift, onRetry };
};

const TodayBody = ({ view, diary, parent, expand, cal }: {
  view: View; diary: ReturnType<typeof useDiary>; parent: ParentTasks; expand: Expand; cal: ReturnType<typeof useTodayView>;
}) => {
  const { day, today } = view.state;
  return <div className="today-page">
    <CalendarCard day={day} today={today} zoom={cal.zoom} info={(d) => dayInfoFor(view.state, diary.state, d)}
      loadStatus={cal.load.status} weekStatus={(d) => weekLoadFor(view.state, diary.state, d)}
      onZoom={cal.onZoom} onShift={cal.onShift} onSelectDay={cal.onSelectDay} onRetry={cal.onRetry} />
    {cal.zoom !== 'day' && <CalendarNotices todayState={view.state} diaryState={diary.state}
      handlers={unsavedHandlers(view, parent, expand, () => cal.setZoom('day'))}
      onRetryDiary={(d) => diary.store.retry(d)} onViewDiary={cal.onSelectDay} />}
    {cal.zoom === 'day' && <><Tasks view={view} parent={parent} expand={expand} />
      <DiarySection day={day} today={today} diary={diary} voice={<DiaryVoice day={day} />} /></>}
  </div>;
};

export const Today = () => {
  const view = useToday();
  const diary = useDiary();
  const [, expand] = useKept<Expanded>('today-details', {});
  const parent = useParentTasks(view.store);
  const { day, today, weeks } = view.state;
  useReturnFocus(view.state, parent);
  const cal = useTodayView(view, diary, parent);
  const diaryEmpty = diary.state.weeks[mondayOf(today)]?.load === 'ready' && !(diary.state.entries[today]?.text.trim());
  useTodayBubble(weeks[mondayOf(today)]?.data && todayLine(activeTasks(view.state, today), diaryEmpty));
  return <DictationProvider day={day} today={view} diary={diary}>
    <TodayBody view={view} diary={diary} parent={parent} expand={expand} cal={cal} />
  </DictationProvider>;
};
