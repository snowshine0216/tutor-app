import { useEffect, useLayoutEffect, type Dispatch, type SetStateAction } from 'react';
import type { Task } from '../today/api';
import { useKept } from '../keep';
import { useTutor } from '../tutor';
import { Calendar } from '../today/Calendar';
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

const photoControls = (state: TodaySnapshot, store: View['store'], check: ReturnType<typeof usePhotoCheck>, task: Task, key: string) => {
  const confirm = check.confirmTarget?.day === state.day && check.confirmTarget.id === task.id
    ? { photo: check.confirmTarget.photo, onConfirm: () => void check.open(state.day, task.id, check.confirmTarget!.photo, true), onCancel: check.cancelConfirm }
    : undefined;
  return {
    state: state.photos?.[key],
    held: state.heldPhotos?.[key],
    checkMessage: state.checkMessages?.[key],
    confirmCheck: confirm,
    checking: check.checkingDay === state.day,
    actions: { ...store.photoActions(state.day, task), check: (p: { name: string; url: string }) => void check.open(state.day, task.id, p) },
  };
};

const renderTask = ({ state, store }: View, expanded: Expanded, expand: Expand, task: Task, parent: ParentTasks, check: ReturnType<typeof usePhotoCheck>) => {
  const key = taskKey(state.day, task.id);
  if (parent.editor?.day === state.day && parent.editor.task?.id === task.id) {
    return <ParentForm key={parent.editor.openId} day={state.day} task={parent.editor.task} parent={parent} />;
  }
  const entry = state.entries[key];
  const open = expanded[key] ?? entry?.status === 'gone-note';
  const write = store.actions(state.day, task);
  const toggle = () => { if (open) write.close(); expand((prev) => ({ ...prev, [key]: !open })); };
  const set: typeof write.set = (patch) => { if (patch.done) expand((prev) => ({ ...prev, [key]: true })); write.set(patch); };
  const edit = parent.enabled && entry?.status !== 'gone-note' ? editControl(state, task, parent) : undefined;
  return <TaskCard key={key} task={task} entry={entry} open={open} photo={photoControls(state, store, check, task, key)}
    actions={{ ...write, toggle, set }} locked={state.lockedIds?.has(task.id)} edit={edit} />;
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

const unsavedHandlers = ({ state, store }: View, parent: ParentTasks, expand: Expand) => ({
  openParent: (notice: Parameters<ParentTasks['openNotice']>[0]) => { store.select(notice.day); parent.openNotice(notice); },
  dismissParent: store.dismissParentNotice,
  dismissGone: store.dismissGoneRecord,
  dismissGoneNote: store.dismissGoneNote,
  retryEntry: (entry: { day: string; base: Task }) => store.actions(entry.day, entry.base).retry(),
  viewEntry: (entry: { day: string; base: Task }) => {
    if (entry.day !== state.day) parent.reset();
    store.select(entry.day);
    expand((prev) => ({ ...prev, [taskKey(entry.day, entry.base.id)]: true }));
  },
  retryPhoto: store.retryPhoto,
  dismissPhoto: store.dismissPhoto,
  openDisabled: parent.dirty || parent.busy,
  lockedIds: state.lockedIds,
});

const taskRows = (state: TodaySnapshot, parent: ParentTasks, day: string) => {
  const tasks = dayTasks(state, day);
  const editing = parent.editor?.day === day ? parent.editor.task : undefined;
  return { tasks, rows: editing && !tasks.some((task) => task.id === editing.id) ? [...tasks, editing] : tasks };
};

const Tasks = ({ view, parent }: { view: View; parent: ParentTasks }) => {
  const [expanded, expand] = useKept<Expanded>('today-details', {});
  const check = usePhotoCheck(view.store);
  const { day, today, goneNotice, weeks } = view.state;
  const items = unsavedItems(view.state);
  const missingPhoto = items.some((i) => i.kind === 'photo' && i.day === day && !i.canRetry) ? undefined : missingPhotoNotice(view.state, day);
  const { tasks, rows } = taskRows(view.state, parent, day);
  const toggle = <button type="button" className="today-button" aria-pressed={parent.enabled}
    disabled={parent.busy} onClick={parent.toggle}>{parent.enabled ? '改好了' : '家长：添加和修改'}</button>;
  return <TaskSection isToday={day === today} tasks={activeTasks(view.state, day, tasks)} gone={goneNotice === day}
    banner={<UnsavedNotice items={items} handlers={unsavedHandlers(view, parent, expand)} />} controls={toggle}
    load={weeks[mondayOf(day)]?.load ?? 'loading'} retry={view.store.retryLoad}>
    <ParentTools day={day} parent={parent} />
    {missingPhoto && <p className="today-save-status today-save-failed" role="status">{missingPhoto}</p>}
    {rows.map((task) => renderTask(view, expanded, expand, task, parent, check))}
  </TaskSection>;
};

export const Today = () => {
  const { state, store } = useToday();
  const diary = useDiary();
  const { day, today, weeks } = state;
  const parent = useParentTasks(store);
  useReturnFocus(state, parent);
  const select = (date: string) => { if (date !== day) parent.reset(); store.select(date); diary.store.select(date); };
  const diaryEmpty = diary.state.weeks[mondayOf(today)]?.load === 'ready' && !(diary.state.entries[today]?.text.trim());
  useTodayBubble(weeks[mondayOf(today)]?.data && todayLine(activeTasks(state, today), diaryEmpty));
  return <DictationProvider day={day} today={{ state, store }} diary={diary}>
    <div className="today-page">
      <Calendar day={day} today={today} read={(date) => activeTasks(state, date)} select={select} />
      <Tasks view={{ state, store }} parent={parent} />
      <DiarySection day={day} today={today} diary={diary} voice={<DiaryVoice day={day} />} />
    </div>
  </DictationProvider>;
};
