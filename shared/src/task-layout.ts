// Pure ordering, grouping, and reorder math for daily tasks and custom sections (T192).
export type TaskSection = { id: string; name: string; sort: number };

export type TaskLayoutItem = {
  id: string;
  title: string;
  done: boolean;
  sectionId: string | null;
  manualOrder: number | null;
};

export type TaskSectionGroup<T extends TaskLayoutItem> = {
  kind: 'todo' | 'custom' | 'done';
  id: string | null;
  name: string;
  tasks: T[];
};

export type DayTaskGroups<T extends TaskLayoutItem> = {
  todo: TaskSectionGroup<T>;
  custom: TaskSectionGroup<T>[];
  done: TaskSectionGroup<T>;
};

export type ReorderPlan = {
  sectionId: string | null;
  orderedIds: string[];
  movedId: string;
};

export const RESERVED_SECTION_NAMES = ['待完成', '已完成'] as const;
const MAX_SECTION_NAME = 30;
const titleCollator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

const cmpStr = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const cmpNum = (a: number, b: number): number => (a < b ? -1 : a > b ? 1 : 0);

export const isValidSectionName = (name: string): boolean => {
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > MAX_SECTION_NAME) return false;
  return !(RESERVED_SECTION_NAMES as readonly string[]).includes(trimmed);
};

export const compareSections = (a: TaskSection, b: TaskSection): number =>
  a.sort !== b.sort ? cmpNum(a.sort, b.sort) : cmpStr(a.id, b.id);

export const compareTaskTitle = (
  a: Pick<TaskLayoutItem, 'id' | 'title'>,
  b: Pick<TaskLayoutItem, 'id' | 'title'>,
): number => {
  const byCollator = titleCollator.compare(a.title, b.title);
  if (byCollator !== 0) return byCollator;
  const byRaw = cmpStr(a.title, b.title);
  return byRaw !== 0 ? byRaw : cmpStr(a.id, b.id);
};

export const compareTasksInSection = (
  a: Pick<TaskLayoutItem, 'id' | 'title' | 'manualOrder'>,
  b: Pick<TaskLayoutItem, 'id' | 'title' | 'manualOrder'>,
): number => {
  if (a.manualOrder !== null && b.manualOrder !== null && a.manualOrder !== b.manualOrder) {
    return cmpNum(a.manualOrder, b.manualOrder);
  }
  if (a.manualOrder !== null && b.manualOrder === null) return -1;
  if (a.manualOrder === null && b.manualOrder !== null) return 1;
  return compareTaskTitle(a, b);
};

const bucketActive = <T extends TaskLayoutItem>(
  tasks: readonly T[],
  sectionIds: ReadonlySet<string>,
): { todo: T[]; bySection: Map<string, T[]>; done: T[] } => {
  const todo: T[] = [];
  const done: T[] = [];
  const bySection = new Map<string, T[]>();
  for (const t of tasks) {
    if (t.done) { done.push(t); continue; }
    if (t.sectionId !== null && sectionIds.has(t.sectionId)) {
      const list = bySection.get(t.sectionId);
      if (list) list.push(t); else bySection.set(t.sectionId, [t]);
    } else {
      todo.push(t);
    }
  }
  return { todo, bySection, done };
};

export const groupTasksForDay = <T extends TaskLayoutItem>(
  tasks: readonly T[],
  sections: readonly TaskSection[],
): DayTaskGroups<T> => {
  const sortedSections = sections.toSorted(compareSections);
  const sectionIds = new Set(sortedSections.map((s) => s.id));
  const { todo, bySection, done } = bucketActive(tasks, sectionIds);
  return {
    todo: { kind: 'todo', id: null, name: '待完成', tasks: todo.toSorted(compareTasksInSection) },
    custom: sortedSections.map((s) => ({
      kind: 'custom', id: s.id, name: s.name, tasks: (bySection.get(s.id) ?? []).toSorted(compareTasksInSection),
    })),
    done: { kind: 'done', id: null, name: '已完成', tasks: done.toSorted(compareTaskTitle) },
  };
};

export const computeReorder = <T extends TaskLayoutItem>(
  tasks: readonly T[],
  sections: readonly TaskSection[],
  dragId: string,
  targetSectionId: string | null,
  targetIndex: number,
): ReorderPlan | null => {
  const drag = tasks.find((t) => t.id === dragId);
  if (!drag || drag.done) return null;
  if (targetSectionId !== null && !sections.some((s) => s.id === targetSectionId)) return null;
  const groups = groupTasksForDay(tasks, sections);
  const target = targetSectionId === null
    ? groups.todo.tasks
    : groups.custom.find((g) => g.id === targetSectionId)!.tasks;
  const dest = target.filter((t) => t.id !== dragId).map((t) => t.id);
  const idx = Math.max(0, Math.min(targetIndex, dest.length));
  return { sectionId: targetSectionId, orderedIds: [...dest.slice(0, idx), dragId, ...dest.slice(idx)], movedId: dragId };
};

export const computeKeyReorder = <T extends TaskLayoutItem>(
  tasks: readonly T[],
  sections: readonly TaskSection[],
  taskId: string,
  delta: -1 | 1,
): ReorderPlan | null => {
  const { todo, custom } = groupTasksForDay(tasks, sections);
  const groups = [todo, ...custom];
  const gIdx = groups.findIndex((g) => g.tasks.some((t) => t.id === taskId));
  const group = groups[gIdx];
  if (!group) return null;
  const tIdx = group.tasks.findIndex((t) => t.id === taskId);
  const nextIdx = tIdx + delta;
  if (nextIdx >= 0 && nextIdx < group.tasks.length) return computeReorder(tasks, sections, taskId, group.id, nextIdx);
  const targetGroup = groups[gIdx + delta];
  if (!targetGroup) return null;
  return computeReorder(tasks, sections, taskId, targetGroup.id, delta === 1 ? 0 : targetGroup.tasks.length);
};

export const applyOrderToTasks = <T extends TaskLayoutItem>(
  tasks: readonly T[],
  sectionId: string | null,
  orderedIds: readonly string[],
): T[] => {
  const pos = new Map(orderedIds.map((id, i) => [id, i]));
  return tasks.map((t) => {
    const idx = pos.get(t.id);
    return idx === undefined ? t : { ...t, sectionId, manualOrder: idx };
  });
};
