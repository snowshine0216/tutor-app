import { groupTasksForDay } from '@tutor/shared';
import type { Task, TaskSection } from '../today/api';
import { ParentForm } from '../today/ParentForm';
import { renderTask, type Expand, type Expanded, type RenderTaskOpts } from '../today/render-task';
import { SectionGroup } from '../today/SectionGroup';
import type { ParentTasks } from '../today/useParentTasks';
import type { usePhotoCheck } from '../today/usePhotoCheck';
import { sectionKeyOf, type useSectionCollapse } from '../today/useSectionCollapse';
import { useTaskDrag } from '../today/useTaskDrag';
import type { useToday } from '../today/useToday';
import type { useDictationControl } from '../dictation/useDictation';

type View = ReturnType<typeof useToday>;
type Collapse = ReturnType<typeof useSectionCollapse>;
type Dictation = ReturnType<typeof useDictationControl>;

type Props = {
  view: View;
  rows: readonly Task[];
  parent: ParentTasks;
  expanded: Expanded;
  expand: Expand;
  collapse: Collapse;
  check: ReturnType<typeof usePhotoCheck>;
  dictation: Dictation;
};

const toLayout = (rows: readonly Task[]) =>
  rows.map((t) => ({ ...t, sectionId: t.sectionId ?? null, manualOrder: t.manualOrder ?? null }));

const isAddingIn = (parent: ParentTasks, day: string, sectionId: string | null) =>
  parent.editor?.day === day && !parent.editor.task && (parent.editor.sectionId ?? null) === sectionId;

const renderInlineAdd = (parent: ParentTasks, day: string, sectionId: string | null, sections: readonly TaskSection[]) =>
  isAddingIn(parent, day, sectionId) ? <ParentForm key={parent.editor!.openId} day={day} parent={parent} sections={sections} /> : null;

const openAdd = (parent: ParentTasks, collapse: Collapse, day: string, sectionId: string | null) => {
  collapse.ensureExpanded(sectionKeyOf(sectionId));
  parent.open(day, undefined, sectionId);
};

const useGroupDrag = (view: View, rows: readonly Task[], sections: readonly TaskSection[], parent: ParentTasks) =>
  useTaskDrag({
    tasks: rows,
    sections,
    disabled: parent.busy || Boolean(parent.editor),
    onReorder: (plan) => void view.store.reorderTasks(plan.sectionId, plan.orderedIds, plan.movedId),
  });

const renderCards = (props: Props, tasks: readonly Task[], opts: RenderTaskOpts) =>
  tasks.map((task) => renderTask(props.view, props.expanded, props.expand, task, props.parent, props.check, props.dictation, opts));

const CustomSections = ({ props, custom, sections, drag, opts }: {
  props: Props;
  custom: ReturnType<typeof groupTasksForDay<Task & { sectionId: string | null; manualOrder: number | null }>>['custom'];
  sections: readonly TaskSection[];
  drag: ReturnType<typeof useTaskDrag>;
  opts: RenderTaskOpts;
}) => <>{custom.map((group) => {
  const sec = sections.find((s) => s.id === group.id)!;
  const key = sectionKeyOf(sec.id);
  const adding = isAddingIn(props.parent, props.view.state.day, sec.id);
  return <SectionGroup key={sec.id} kind="custom" section={sec} title={sec.name} count={group.tasks.length}
    collapsed={!adding && props.collapse.isCollapsed(key)} onToggle={() => props.collapse.toggle(key)}
    parent={props.parent} day={props.view.state.day}
    isDropTarget={drag.draggingId !== null && drag.dropTarget?.sectionId === sec.id}
    emptyLabel="这个分区这天没有任务。"
    onAdd={() => openAdd(props.parent, props.collapse, props.view.state.day, sec.id)}
    onRename={props.view.store.renameSection} onDelete={props.view.store.deleteSection}>
    {renderInlineAdd(props.parent, props.view.state.day, sec.id, sections)}
    {renderCards(props, group.tasks, opts)}
  </SectionGroup>;
})}</>;

const TodoSection = ({ props, todo, sections, customCount, doneCount, drag, opts }: {
  props: Props;
  todo: { name: string; tasks: Task[] };
  sections: readonly TaskSection[];
  customCount: number;
  doneCount: number;
  drag: ReturnType<typeof useTaskDrag>;
  opts: RenderTaskOpts;
}) => {
  const { parent, collapse, view } = props;
  const { day } = view.state;
  const adding = isAddingIn(parent, day, null);
  return <SectionGroup kind="todo" title={todo.name} count={todo.tasks.length}
    collapsed={!adding && collapse.isCollapsed('default')} onToggle={() => collapse.toggle('default')}
    parent={parent} day={day} isDropTarget={drag.draggingId !== null && drag.dropTarget?.sectionId === null}
    emptyLabel={customCount || doneCount ? '待完成的任务都空啦。' : '这天没有任务。'}
    onAdd={() => openAdd(parent, collapse, day, null)}>
    {renderInlineAdd(parent, day, null, sections)}
    {renderCards(props, todo.tasks, opts)}
  </SectionGroup>;
};

export const GroupedTasks = (props: Props) => {
  const { view, rows, parent, collapse } = props;
  const sections = view.state.sections ?? [];
  const { todo, custom, done } = groupTasksForDay(toLayout(rows), sections);
  const drag = useGroupDrag(view, rows, sections, parent);
  const opts: RenderTaskOpts = {
    sections,
    onUncheck: (task) => collapse.ensureExpanded(sectionKeyOf(task.sectionId)),
    bindDrag: drag.bindHandle,
  };
  return <>
    <TodoSection props={props} todo={todo} sections={sections} customCount={custom.length} doneCount={done.tasks.length} drag={drag} opts={opts} />
    <CustomSections props={props} custom={custom} sections={sections} drag={drag} opts={opts} />
    {done.tasks.length > 0 && <SectionGroup kind="done" title={done.name} count={done.tasks.length}
      collapsed={collapse.isCollapsed('done')} onToggle={() => collapse.toggle('done')}>
      {renderCards(props, done.tasks, { sections, onUncheck: opts.onUncheck })}
    </SectionGroup>}
  </>;
};
