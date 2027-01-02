import { useEffect, useState } from 'react';
import type { Task } from './api';

type CollapseState = { day: string; map: Readonly<Record<string, boolean>> };

export const sectionKeyOf = (sectionId: string | null | undefined): string => sectionId ?? 'default';

export const taskSectionKey = (task: Pick<Task, 'done' | 'sectionId'>): string =>
  task.done ? 'done' : sectionKeyOf(task.sectionId);

export const nextCollapseMap = (prev: CollapseState, day: string): CollapseState =>
  prev.day === day ? prev : { day, map: {} };

export const isSectionCollapsed = (map: Readonly<Record<string, boolean>>, key: string): boolean =>
  map[key] ?? key === 'done';

export const withExpandedOnDay = (prev: CollapseState, targetDay: string, key: string): CollapseState => {
  const base = nextCollapseMap(prev, targetDay);
  if (!isSectionCollapsed(base.map, key)) return base;
  return { day: targetDay, map: { ...base.map, [key]: false } };
};

export const withDoneCleared = (prev: CollapseState, day: string, empty: boolean): CollapseState => {
  if (!empty || prev.day !== day || prev.map.done === undefined) return prev;
  const { done: _drop, ...rest } = prev.map;
  return { day, map: rest };
};

export const useSectionCollapse = (day: string) => {
  const [state, setState] = useState<CollapseState>({ day, map: {} });
  useEffect(() => { setState((prev) => (prev.day === day ? prev : { day, map: {} })); }, [day]);
  const current = nextCollapseMap(state, day);
  return {
    isCollapsed: (key: string) => isSectionCollapsed(current.map, key),
    toggle: (key: string) => setState((prev) => {
      const base = nextCollapseMap(prev, day);
      return { day, map: { ...base.map, [key]: !isSectionCollapsed(base.map, key) } };
    }),
    ensureExpanded: (key: string) => setState((prev) => withExpandedOnDay(prev, day, key)),
    expandOnDay: (targetDay: string, key: string) => setState((prev) => withExpandedOnDay(prev, targetDay, key)),
    clearDoneIfEmpty: (empty: boolean) => setState((prev) => withDoneCleared(prev, day, empty)),
    collapseDone: () => setState((prev) => withDoneCleared(prev, day, true)),
  };
};
