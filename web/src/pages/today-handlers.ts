import type { useTodayView } from '../calendar/useTodayView';
import type { useDiary } from '../diary/useDiary';
import type { Task } from '../today/api';
import type { Expand } from '../today/render-task';
import type { ParentTasks } from '../today/useParentTasks';
import type { useToday } from '../today/useToday';
import { taskSectionKey } from '../today/useSectionCollapse';
import { dayTasks } from '../today/view';
import { taskKey } from '../today/writes';

type View = ReturnType<typeof useToday>;
type DiaryView = ReturnType<typeof useDiary>;
type TodayView = ReturnType<typeof useTodayView>;
type DayEntry = { day: string; base: Task };
type ExpandOnDay = (day: string, key: string) => void;

const navigation = ({ state, store }: View, diary: DiaryView, parent: ParentTasks, expand: Expand, cal: TodayView, expandOnDay?: ExpandOnDay) => ({
  openParent: (notice: Parameters<ParentTasks['openNotice']>[0]) => {
    if (store.snapshot().savingNoticeKeys?.has(notice.key)) return;
    if (parent.openEditorKey === notice.key) { cal.showDay(); return; }
    if (parent.busy || parent.dirty) return;
    parent.openNotice(notice); cal.showDay(); store.select(notice.day); diary.store.select(notice.day);
  },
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
