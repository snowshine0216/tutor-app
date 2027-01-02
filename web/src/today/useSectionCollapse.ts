import { useState } from 'react';
import type { Task } from './api';

type CollapseState = { day: string; map: Readonly<Record<string, boolean>> };

export const sectionKeyOf = (sectionId: string | null | undefined): string => sectionId ?? 'default';

export const taskSectionKey = (task: Pick<Task, 'done' | 'sectionId'>): string =>
  task.done ? 'done' : sectionKeyOf(task.sectionId);

export const nextCollapseMap = (prev: CollapseState, day: string): CollapseState =>
  prev.day === day ? prev : { day, map: {} };

export const isSectionCollapsed = (map: Readonly<Record<string, boolean>>, key: string): boolean =>
  map[key] ?? key === 'done';

export const useSectionCollapse = (day: string) => {
  const [state, setState] = useState<CollapseState>({ day, map: {} });
  const current = nextCollapseMap(state, day);
  const toggle = (key: string) => setState((prev) => {
    const base = nextCollapseMap(prev, day);
    return { day, map: { ...base.map, [key]: !isSectionCollapsed(base.map, key) } };
  });
  const ensureExpanded = (key: string) => setState((prev) => {
    const base = nextCollapseMap(prev, day);
    if (!isSectionCollapsed(base.map, key)) return base;
    return { day, map: { ...base.map, [key]: false } };
  });
  return { isCollapsed: (key: string) => isSectionCollapsed(current.map, key), toggle, ensureExpanded };
};
