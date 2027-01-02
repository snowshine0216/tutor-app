import type { useTodayView } from '../calendar/useTodayView';
import type { useDiary } from '../diary/useDiary';
import type { Task } from '../today/api';
import type { Expand } from '../today/render-task';
import type { ParentTasks } from '../today/useParentTasks';
import type { useToday } from '../today/useToday';
import { sectionKeyOf, taskSectionKey } from '../today/useSectionCollapse';
import { dayTasks } from '../today/view';
import { taskKey } from '../today/writes';

type View = ReturnType<typeof useToday>;
type DiaryView = ReturnType<typeof useDiary>;
type TodayView = ReturnType<typeof useTodayView>;
type DayEntry = { day: string; base: Task };
type ExpandOnDay = (day: string, key: string) => void;

const noticeSectionKey = (state: View['state'], notice: Parameters<ParentTasks['openNotice']>[0]): string => {
  if (!notice.task) return sectionKeyOf(notice.draft.sectionId);
  const effective = dayTasks(state, notice.day).find((t) => t.id === notice.task?.id) ?? notice.task;
  return taskSectionKey(effective);
};

const openNoticeParent = (store: View['store'], diary: DiaryView, parent: ParentTasks, cal: TodayView, notice: Parameters<ParentTasks['openNotice']>[0], expandOnDay?: ExpandOnDay) => {
  if (store.snapshot().savingNoticeKeys?.has(notice.key)) return;
  const key = noticeSectionKey(store.snapshot(), notice);
  if (parent.openEditorKey === notice.key) { cal.showDay(); expandOnDay?.(notice.day, key); return; }
  if (parent.busy || parent.dirty) return;
  parent.openNotice(notice); cal.showDay(); store.select(notice.day); diary.store.select(notice.day);
  expandOnDay?.(notice.day, key);
};

const navigation = ({ state, store }: View, diary: DiaryView, parent: ParentTasks, expand: Expand, cal: TodayView, expandOnDay?: ExpandOnDay) => ({
  openParent: (notice: Parameters<ParentTasks['openNotice']>[0]) => openNoticeParent(store, diary, parent, cal, notice, expandOnDay),
  viewEntry: (entry: DayEntry) => {
    const covered = parent.editor?.day === entry.day && parent.editor.task?.id === entry.base.id;
    if (entry.day !== state.day) parent.leaveDay(entry.day);
    else if (covered && !parent.busy) parent.leaveForm();
    const effective = dayTasks(store.snapshot(), entry.day).find((t) => t.id === entry.base.id) ?? entry.base;
    cal.showDay(); store.select(entry.day); diary.store.select(entry.day);
    expandOnDay?.(entry.day, taskSectionKey(effective));
    expand((prev) => ({ ...prev, [taskKey(entry.day, entry.base.id)]: true }));
  },
  viewDiary: cal.onSelectDay,
});

export const unsavedHandlers = (view: View, diary: DiaryView, parent: ParentTasks, expand: Expand, cal: TodayView, expandOnDay?: ExpandOnDay) => ({
  ...navigation(view, diary, parent, expand, cal, expandOnDay),
  dismissParent: (key: string) => {
    if (view.store.snapshot().savingNoticeKeys?.has(key)) return;
    view.store.dismissParentNotice(key); parent.dismissOpen(key);
  },
  dismissGone: view.store.dismissGoneRecord,
  dismissGoneNote: view.store.dismissGoneNote,
  dismissMinutes: view.store.dismissInvalidMinutes,
  retryEntry: (entry: DayEntry) => view.store.actions(entry.day, entry.base).retry(),
  retryPhoto: view.store.retryPhoto,
  dismissPhoto: view.store.dismissPhoto,
  retryDiary: diary.store.retry,
  openDisabled: parent.dirty || parent.busy,
  openEditorKey: parent.openEditorKey,
  lockedIds: view.state.lockedIds,
});
