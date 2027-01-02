import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { computeReorder, groupTasksForDay, type ReorderPlan } from '@tutor/shared';
import type { Task, TaskSection } from './api';

const DRAG_THRESHOLD_PX = 6;
type DropTarget = { sectionId: string | null; index: number };
export type DragHandleState = {
  disabled: boolean;
  dragging: boolean;
  onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerUp: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerCancel: () => void;
  onKeyDown: (e: ReactKeyboardEvent<HTMLButtonElement>) => void;
};

type ActiveDrag = { id: string; pointerId: number; startX: number; startY: number; active: boolean; target: DropTarget | null };
type Options = {
  tasks: readonly Task[];
  sections: readonly TaskSection[];
  disabled: boolean;
  onReorder: (plan: ReorderPlan) => void;
};

const toLayout = (tasks: readonly Task[]) =>
  tasks.map((t) => ({ ...t, sectionId: t.sectionId ?? null, manualOrder: t.manualOrder ?? null }));

const countBefore = (el: Element, clientY: number, dragId: string): number => {
  const cards = [...el.querySelectorAll('[data-task-card]')].filter((c) => c.getAttribute('data-task-card') !== dragId);
  return cards.filter((c) => {
    const r = c.getBoundingClientRect();
    return clientY > r.top + r.height / 2;
  }).length;
};

export const findDropTarget = (
  _clientX: number, clientY: number, dragId: string, root: ParentNode = document,
): DropTarget | null => {
  const containers = [...root.querySelectorAll('[data-section-drop]')];
  const hit = containers.find((el) => {
    const r = el.getBoundingClientRect();
    return clientY >= r.top && clientY <= r.bottom;
  });
  if (!hit) return null;
  const raw = hit.getAttribute('data-section-drop');
  return { sectionId: !raw || raw === 'default' ? null : raw, index: countBefore(hit, clientY, dragId) };
};

export const computeKeyMove = (
  tasks: readonly Task[], sections: readonly TaskSection[], taskId: string, delta: -1 | 1,
): ReorderPlan | null => {
  const grouped = groupTasksForDay(toLayout(tasks), sections);
  const group = [grouped.todo, ...grouped.custom].find((g) => g.tasks.some((t) => t.id === taskId));
  if (!group) return null;
  const idx = group.tasks.findIndex((t) => t.id === taskId);
  const next = idx + delta;
  if (next < 0 || next >= group.tasks.length) return null;
  return computeReorder(toLayout(tasks), sections, taskId, group.id, next);
};

const shouldStartPointer = (e: ReactPointerEvent<HTMLButtonElement>, disabled: boolean) =>
  !disabled && (e.pointerType === 'touch' || e.button === 0);

const useEscapeCancel = (draggingId: string | null, reset: () => void) => {
  useEffect(() => {
    if (!draggingId) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') reset(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [draggingId]);
};

const handlePointerMove = (
  e: ReactPointerEvent<HTMLButtonElement>, ref: { current: ActiveDrag | null },
  setDraggingId: (id: string | null) => void, setDropTarget: (t: DropTarget | null) => void,
) => {
  const cur = ref.current;
  if (!cur || cur.pointerId !== e.pointerId) return;
  const crossed = cur.active || Math.hypot(e.clientX - cur.startX, e.clientY - cur.startY) >= DRAG_THRESHOLD_PX;
  if (!crossed) return;
  const target = findDropTarget(e.clientX, e.clientY, cur.id);
  ref.current = { ...cur, active: true, target };
  setDraggingId(cur.id); setDropTarget(target);
};

const handlePointerUp = (
  e: ReactPointerEvent<HTMLButtonElement>, ref: { current: ActiveDrag | null }, opts: Options, reset: () => void,
) => {
  const cur = ref.current;
  if (!cur || cur.pointerId !== e.pointerId) return;
  if (cur.active && cur.target) {
    const plan = computeReorder(toLayout(opts.tasks), opts.sections, cur.id, cur.target.sectionId, cur.target.index);
    if (plan) opts.onReorder(plan);
  }
  reset();
};

const makeHandleBinder = (
  ref: { current: ActiveDrag | null }, draggingId: string | null, opts: Options,
  setDraggingId: (id: string | null) => void, setDropTarget: (t: DropTarget | null) => void,
  reset: () => void, moveByKey: (id: string, delta: -1 | 1) => void,
) => (task: Task): DragHandleState => ({
  disabled: opts.disabled, dragging: draggingId === task.id,
  onPointerDown: (e) => {
    if (!shouldStartPointer(e, opts.disabled)) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    ref.current = { id: task.id, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, active: false, target: null };
  },
  onPointerMove: (e) => handlePointerMove(e, ref, setDraggingId, setDropTarget),
  onPointerUp: (e) => handlePointerUp(e, ref, opts, reset),
  onPointerCancel: reset,
  onKeyDown: (e) => {
    if (e.key === 'ArrowUp') { e.preventDefault(); moveByKey(task.id, -1); }
    if (e.key === 'ArrowDown') { e.preventDefault(); moveByKey(task.id, 1); }
  },
});

export const useTaskDrag = (opts: Options) => {
  const ref = useRef<ActiveDrag | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const reset = () => { ref.current = null; setDraggingId(null); setDropTarget(null); };
  useEscapeCancel(draggingId, reset);
  const moveByKey = (taskId: string, delta: -1 | 1) => {
    if (opts.disabled) return;
    const plan = computeKeyMove(opts.tasks, opts.sections, taskId, delta);
    if (plan) opts.onReorder(plan);
  };
  const bindHandle = makeHandleBinder(ref, draggingId, opts, setDraggingId, setDropTarget, reset, moveByKey);
  return { draggingId, dropTarget, bindHandle, moveByKey };
};
