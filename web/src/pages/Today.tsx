import { useEffect, useLayoutEffect, useRef } from 'react';
import { useKept } from '../keep';
import { useTutor } from '../tutor';
import { CalendarCard } from '../calendar/CalendarCard';
import { dayInfoFor, weekLoadFor } from '../calendar/totals';
import { useTodayView } from '../calendar/useTodayView';
import { mondayOf } from '../today/days';
import { returnFocusId } from '../today/parent-review';
import { useParentTasks, type ParentTasks } from '../today/useParentTasks';
import type { Expand, Expanded } from '../today/render-task';
import { SectionManager } from '../today/SectionManager';
import { TaskSection } from '../today/TaskSection';
import { usePhotoCheck } from '../today/usePhotoCheck';
import { taskSectionKey, useSectionCollapse } from '../today/useSectionCollapse';
import { UnsavedNotice } from '../today/UnsavedNotice';
import { unsavedItems } from '../today/unsaved';
import type { TodaySnapshot } from '../today/store';
import { useToday } from '../today/useToday';
import { DiarySection } from '../diary/DiarySection';
import { useDiary } from '../diary/useDiary';
import {
  ActiveVoiceBanner, DiaryVoice, DictationProvider, useDictationControl,
} from '../dictation/useDictation';
import type { DictationTarget } from '../dictation/store-types';
import { activeTasks, dayTasks, missingPhotoNotice, todayLine } from '../today/view';
import { taskKey } from '../today/writes';
import { unsavedHandlers } from './today-handlers';
import { collapsedTaskIds, GroupedTasks } from './today-sections';
import '../today/today.css';
import '../today/sections.css';

type View = ReturnType<typeof useToday>;
type DiaryView = ReturnType<typeof useDiary>;
type TodayView = ReturnType<typeof useTodayView>;

const useTodayBubble = (text: string | undefined) => {
  const { say, clearBubble } = useTutor();
  const lastText = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (text === undefined) return;
    lastText.current = text;
    say(text);
  }, [text, say]);
  useEffect(() => () => { if (lastText.current !== undefined) clearBubble(lastText.current); }, [clearBubble]);
};

const useSyncDiaryDay = (store: View['store'], diaryStore: DiaryView['store']) => {
  useEffect(() => {
    let syncing = false;
    const sync = () => {
      if (syncing) return;
      const next = store.snapshot().day;
      if (diaryStore.snapshot().day === next) return;
      syncing = true;
      try { diaryStore.select(next); } finally { syncing = false; }
    };
    sync();
    const u1 = store.subscribe(sync);
    const u2 = diaryStore.subscribe(sync);
    return () => { u1(); u2(); };
  }, [store, diaryStore]);
};

const useReturnFocus = (state: TodaySnapshot, parent: ParentTasks) => {
  useLayoutEffect(() => {
    if (!parent.focusReturn || parent.busy || state.dayShown === false) return;
    const { day, weeks } = state;
    const id = returnFocusId(parent.focusReturn, day, weeks[mondayOf(day)]?.load, activeTasks(state, day));
    if (!id) return;
    const button = document.getElementById(id);
    if (!button || button.matches(':disabled')) return;
    button.focus();
    parent.clearFocus();
  }, [state, parent]);
};

const ParentTools = ({ view, parent }: { view: View; parent: ParentTasks }) => (
  <>
    {parent.enabled && <div className="today-parent-tools">
      <SectionManager onCreate={view.store.createSection} disabled={parent.busy} />
    </div>}
    {!parent.editor && <p className="today-parent-status" role="status">{parent.feedback?.text}</p>}
  </>
);

const taskRows = (state: TodaySnapshot, parent: ParentTasks, day: string) => {
  const tasks = dayTasks(state, day);
  const editing = parent.editor?.day === day ? parent.editor.task : undefined;
  return { tasks, rows: editing && !tasks.some((task) => task.id === editing.id) ? [...tasks, editing] : tasks };
};

const missingPhotoFor = (view: View, diary: DiaryView, parent: ParentTasks, day: string) => {
  const editing = parent.editor?.day === day && parent.editor.task ? { day, id: parent.editor.task.id } : undefined;
  const items = unsavedItems(view.state, diary.state.entries, editing);
  return items.some((i) => i.kind === 'photo' && i.day === day && !i.canRetry) ? undefined : missingPhotoNotice(view.state, day);
};

const Tasks = ({
  view, diary, parent, expanded, expand, collapse,
}: { view: View; diary: DiaryView; parent: ParentTasks; expanded: Expanded; expand: Expand; collapse: ReturnType<typeof useSectionCollapse> }) => {
  const check = usePhotoCheck(view.store);
  const dictation = useDictationControl();
  const { day, today, goneNotice, weeks, orderError } = view.state;
  const missingPhoto = missingPhotoFor(view, diary, parent, day);
  const { tasks, rows } = taskRows(view.state, parent, day);
  const load = weeks[mondayOf(day)]?.load ?? 'loading';
  const showGroups = load === 'ready' || rows.length > 0 || Boolean(parent.editor) || parent.enabled;
  const toggle = <button type="button" className="today-button" aria-pressed={parent.enabled}
    disabled={parent.busy} onClick={parent.toggle}>{parent.enabled ? '改好了' : '家长：添加和修改'}</button>;
  return <TaskSection isToday={day === today} tasks={activeTasks(view.state, day, tasks)} gone={goneNotice === day}
    controls={toggle} load={load} retry={view.store.retryLoad} hideEmpty>
    <ParentTools view={view} parent={parent} />
    {orderError && <p className="today-save-status today-save-failed" role="alert">{orderError}</p>}
    {missingPhoto && <p className="today-save-status today-save-failed" role="status">{missingPhoto}</p>}
    {showGroups && <GroupedTasks view={view} rows={rows} load={load} parent={parent} expanded={expanded} expand={expand}
      collapse={collapse} check={check} dictation={dictation} />}
  </TaskSection>;
};

const Calendar = ({ view, diary, cal }: { view: View; diary: DiaryView; cal: TodayView }) => (
  <CalendarCard day={view.state.day} today={view.state.today} zoom={cal.zoom} sections={view.state.sections}
    info={(d) => dayInfoFor(view.state, diary.state, d)}
    loadStatus={cal.load.status} weekStatus={(d) => weekLoadFor(view.state, diary.state, d)}
    onZoom={cal.onZoom} onShift={cal.onShift} onSelectDay={cal.onSelectDay} onRetry={cal.onRetry} />
);

const goToVoice = (view: View, cal: TodayView, expand: Expand, collapse: ReturnType<typeof useSectionCollapse>) => (target: DictationTarget) => {
  cal.onSelectDay(target.day);
  if (target.kind !== 'note') return;
  const hit = dayTasks(view.store.snapshot(), target.day).find((t) => t.id === target.taskId);
  if (hit) collapse.expandOnDay(target.day, taskSectionKey(hit));
  expand((prev) => ({ ...prev, [taskKey(target.day, target.taskId)]: true }));
};

const todayUnsaved = (view: View, diary: DiaryView, parent: ParentTasks, cal: TodayView, collapse: ReturnType<typeof useSectionCollapse>) => {
  const { day } = view.state;
  const hiddenIds = collapsedTaskIds(dayTasks(view.state, day), view.state.sections ?? [], collapse.isCollapsed);
  const editing = parent.editor?.day === day && parent.editor.task ? { day, id: parent.editor.task.id } : undefined;
  return unsavedItems(view.state, diary.state.entries, editing, cal.zoom !== 'day' ? parent.currentNotice() : undefined, hiddenIds);
};

const TodayBody = ({ view, diary, parent, expanded, expand }: {
  view: View; diary: DiaryView; parent: ParentTasks; expanded: Expanded; expand: Expand;
}) => {
  const { day, today } = view.state;
  const cal = useTodayView(view, diary, parent);
  const collapse = useSectionCollapse(day);
  const handlers = unsavedHandlers(view, diary, parent, expand, cal, collapse.expandOnDay);
  const editing = parent.editor?.day === day && parent.editor.task ? { day, id: parent.editor.task.id } : undefined;
  const items = todayUnsaved(view, diary, parent, cal, collapse);
  return <DictationProvider day={day} today={view} diary={diary} onGoTo={goToVoice(view, cal, expand, collapse)}>
    <div className="today-page" onInputCapture={() => view.store.cancelCheck()}>
      <Calendar view={view} diary={diary} cal={cal} />
      <ActiveVoiceBanner day={day} dayShown={cal.zoom === 'day'} expanded={expanded} editingTaskId={editing?.id} />
      <UnsavedNotice items={items} handlers={handlers} />
      <div className="today-day-content" hidden={cal.zoom !== 'day'}>
        <Tasks view={view} diary={diary} parent={parent} expanded={expanded} expand={expand} collapse={collapse} />
        <DiarySection day={day} today={today} diary={diary} voice={<DiaryVoice day={day} />} />
      </div>
    </div>
  </DictationProvider>;
};

export const Today = () => {
  const view = useToday();
  const diary = useDiary();
  const [expanded, expand] = useKept<Expanded>('today-details', {});
  const parent = useParentTasks(view.store);
  useReturnFocus(view.state, parent);
  useSyncDiaryDay(view.store, diary.store);
  const { today, weeks } = view.state;
  const diaryEmpty = diary.state.weeks[mondayOf(today)]?.load === 'ready' && !(diary.state.entries[today]?.text.trim());
  const bubble = weeks[mondayOf(today)]?.load === 'ready' ? todayLine(activeTasks(view.state, today), diaryEmpty) : undefined;
  useTodayBubble(bubble);
  return <TodayBody view={view} diary={diary} parent={parent} expanded={expanded} expand={expand} />;
};
