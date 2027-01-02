import { useEffect } from 'react';
import { groupTasksForDay } from '@tutor/shared';
import type { Task, TaskSection } from '../today/api';
import { ParentForm } from '../today/ParentForm';
import { renderTask, type Expand, type Expanded, type RenderTaskOpts } from '../today/render-task';
import { SectionGroup } from '../today/SectionGroup';
import type { Load } from '../today/store';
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
  load: Load;
  parent: ParentTasks;
  expanded: Expanded;
  expand: Expand;
  collapse: Collapse;
  check: ReturnType<typeof usePhotoCheck>;
  dictation: Dictation;
};

const toLayout = (rows: readonly Task[]) =>
  rows.map((t) => ({ ...t, sectionId: t.sectionId ?? null, manualOrder: t.manualOrder ?? null }));

export const collapsedTaskIds = (
  rows: readonly Task[], sections: readonly TaskSection[], isCollapsed: (key: string) => boolean,
): ReadonlySet<string> => {
  const { todo, custom, done } = groupTasksForDay(toLayout(rows), sections);
  const hidden = new Set<string>();
  if (isCollapsed('default')) todo.tasks.forEach((t) => hidden.add(t.id));
  custom.forEach((g) => { if (g.id && isCollapsed(sectionKeyOf(g.id))) g.tasks.forEach((t) => hidden.add(t.id)); });
  if (isCollapsed('done')) done.tasks.forEach((t) => hidden.add(t.id));
  return hidden;
};

export const keptFormFor = (parent: ParentTasks, day: string, sectionId: string | null | undefined, tasks: readonly Task[], sections: readonly TaskSection[]) => {
  if (parent.editor?.day !== day) return null;
  if (!parent.editor.task) {
    if (sectionId === undefined) return null;
    const raw = parent.editor.sectionId;
    const target = raw && sections.some((s) => s.id === raw) ? raw : null;
    return target === sectionId ? <ParentForm key={parent.editor.openId} day={day} parent={parent} sections={sections} /> : null;
  }
  const hit = tasks.some((t) => t.id === parent.editor?.task?.id);
  return hit ? <ParentForm key={parent.editor.openId} day={day} task={parent.editor.task} parent={parent} sections={sections} /> : null;
};

const openAdd = (parent: ParentTasks, collapse: Collapse, day: string, sectionId: string | null) => {
  collapse.ensureExpanded(sectionKeyOf(sectionId));
  parent.open(day, undefined, sectionId);
};

export const isDragDisabled = (parent: Pick<ParentTasks, 'busy' | 'editor'>) => parent.busy || Boolean(parent.editor);
const toggleSection = (props: Props, key: string) => { props.view.store.cancelCheck(); props.collapse.toggle(key); };

const useGroupDrag = (view: View, rows: readonly Task[], sections: readonly TaskSection[], parent: ParentTasks, collapse: Collapse) =>
  useTaskDrag({
    tasks: rows,
    sections,
    disabled: isDragDisabled(parent),
    onReorder: (plan) => void view.store.reorderTasks(plan.sectionId, plan.orderedIds, plan.movedId),
    onKeyMove: (plan) => collapse.ensureExpanded(sectionKeyOf(plan.sectionId)),
  });

const renderCards = (props: Props, tasks: readonly Task[], opts: RenderTaskOpts) =>
  tasks
    .filter((t) => !(props.parent.editor?.day === props.view.state.day && props.parent.editor.task?.id === t.id))
    .map((task) => renderTask(props.view, props.expanded, props.expand, task, props.parent, props.check, props.dictation, opts));

const CustomSections = ({ props, custom, sections, drag, opts }: {
  props: Props;
  custom: ReturnType<typeof groupTasksForDay<Task & { sectionId: string | null; manualOrder: number | null }>>['custom'];
  sections: readonly TaskSection[];
  drag: ReturnType<typeof useTaskDrag>;
  opts: RenderTaskOpts;
}) => <>{custom.map((group) => {
  const sec = sections.find((s) => s.id === group.id)!;
  const key = sectionKeyOf(sec.id);
  const { day } = props.view.state;
  return <SectionGroup key={sec.id} kind="custom" section={sec} title={sec.name} count={group.tasks.length}
    collapsed={props.collapse.isCollapsed(key)} onToggle={() => toggleSection(props, key)}
    parent={props.parent} day={day} isDropTarget={drag.draggingId !== null && drag.dropTarget?.sectionId === sec.id}
    emptyLabel="这个分区这天没有任务。" keptOpen={keptFormFor(props.parent, day, sec.id, group.tasks, sections)}
    onAdd={() => openAdd(props.parent, props.collapse, day, sec.id)}
    onRename={props.view.store.renameSection} onDelete={props.view.store.deleteSection}>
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
  return <SectionGroup kind="todo" title={todo.name} count={todo.tasks.length}
    collapsed={collapse.isCollapsed('default')} onToggle={() => toggleSection(props, 'default')}
    parent={parent} day={day} isDropTarget={drag.draggingId !== null && drag.dropTarget?.sectionId === null}
    emptyLabel={customCount || doneCount ? '待完成的任务都空啦。' : '这天没有任务。'}
    keptOpen={keptFormFor(parent, day, null, todo.tasks, sections)}
    onAdd={() => openAdd(parent, collapse, day, null)}>
    {renderCards(props, todo.tasks, opts)}
  </SectionGroup>;
};

const DoneSection = ({ props, done, sections, onUncheck }: {
  props: Props;
  done: { name: string; tasks: Task[] };
  sections: readonly TaskSection[];
  onUncheck: RenderTaskOpts['onUncheck'];
}) => done.tasks.length > 0 ? <SectionGroup kind="done" title={done.name} count={done.tasks.length}
  collapsed={props.collapse.isCollapsed('done')} onToggle={() => toggleSection(props, 'done')}
  keptOpen={keptFormFor(props.parent, props.view.state.day, undefined, done.tasks, sections)}>
  {renderCards(props, done.tasks, { sections, onUncheck })}
</SectionGroup> : null;

export const GroupedTasks = (props: Props) => {
  const { view, rows, load, parent, collapse } = props;
  const sections = view.state.sections ?? [];
  const { todo, custom, done } = groupTasksForDay(toLayout(rows), sections);
  const doneEmpty = load === 'ready' && done.tasks.length === 0;
  useEffect(() => { collapse.clearDoneIfEmpty(doneEmpty); }, [doneEmpty]);
  const drag = useGroupDrag(view, rows, sections, parent, collapse);
  const opts: RenderTaskOpts = {
    sections,
    onCheck: () => collapse.collapseDone(),
    onUncheck: (task) => collapse.ensureExpanded(sectionKeyOf(task.sectionId)),
    bindDrag: drag.bindHandle,
  };
  return <>
    <TodoSection props={props} todo={todo} sections={sections} customCount={custom.length} doneCount={done.tasks.length} drag={drag} opts={opts} />
    <CustomSections props={props} custom={custom} sections={sections} drag={drag} opts={opts} />
    <DoneSection props={props} done={done} sections={sections} onUncheck={opts.onUncheck} />
  </>;
};
