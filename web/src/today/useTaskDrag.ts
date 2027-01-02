import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { computeKeyReorder, computeReorder, type ReorderPlan } from '@tutor/shared';
import type { Task, TaskSection } from './api';

const DRAG_THRESHOLD_PX = 6;
const EDGE_PX = 64;
const MAX_SCROLL_PX = 16;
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

type ActiveDrag = {
  id: string; pointerId: number; startX: number; startY: number;
  clientX: number; clientY: number; active: boolean; target: DropTarget | null;
};
type DragRefs = { active: { current: ActiveDrag | null }; raf: { current: number | null } };
type DragSetters = { setDraggingId: (id: string | null) => void; setDropTarget: (t: DropTarget | null) => void };
type Options = {
  tasks: readonly Task[];
  sections: readonly TaskSection[];
  disabled: boolean;
  onReorder: (plan: ReorderPlan) => void;
  onKeyMove?: (plan: ReorderPlan) => void;
};

export const edgeScrollDelta = (clientY: number, viewportHeight: number): number => {
  if (viewportHeight <= 0) return 0;
  if (clientY < EDGE_PX) return -Math.ceil(((EDGE_PX - Math.max(0, clientY)) / EDGE_PX) * MAX_SCROLL_PX);
  if (clientY > viewportHeight - EDGE_PX) {
    return Math.ceil(((Math.min(viewportHeight, clientY) - (viewportHeight - EDGE_PX)) / EDGE_PX) * MAX_SCROLL_PX);
  }
  return 0;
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
): ReorderPlan | null => computeKeyReorder(toLayout(tasks), sections, taskId, delta);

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

const stopAutoScroll = (refs: DragRefs) => {
  if (refs.raf.current !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(refs.raf.current);
  refs.raf.current = null;
};

const stepAutoScroll = (refs: DragRefs, setters: DragSetters) => {
  refs.raf.current = null;
  const cur = refs.active.current;
  if (!cur?.active || typeof window === 'undefined') return;
  const delta = edgeScrollDelta(cur.clientY, window.innerHeight);
  if (delta === 0) return;
  window.scrollBy?.(0, delta);
  const target = findDropTarget(cur.clientX, cur.clientY, cur.id);
  refs.active.current = { ...cur, target };
  setters.setDropTarget(target);
  refs.raf.current = requestAnimationFrame(() => stepAutoScroll(refs, setters));
};

const ensureAutoScroll = (refs: DragRefs, setters: DragSetters, clientY: number) => {
  if (typeof window === 'undefined' || typeof requestAnimationFrame !== 'function') return;
  if (edgeScrollDelta(clientY, window.innerHeight) === 0) { stopAutoScroll(refs); return; }
  if (refs.raf.current === null) refs.raf.current = requestAnimationFrame(() => stepAutoScroll(refs, setters));
};

const handlePointerMove = (e: ReactPointerEvent<HTMLButtonElement>, refs: DragRefs, setters: DragSetters) => {
  const cur = refs.active.current;
  if (!cur || cur.pointerId !== e.pointerId) return;
  const crossed = cur.active || Math.hypot(e.clientX - cur.startX, e.clientY - cur.startY) >= DRAG_THRESHOLD_PX;
  if (!crossed) return;
  const target = findDropTarget(e.clientX, e.clientY, cur.id);
  refs.active.current = { ...cur, clientX: e.clientX, clientY: e.clientY, active: true, target };
  setters.setDraggingId(cur.id); setters.setDropTarget(target);
  ensureAutoScroll(refs, setters, e.clientY);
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
  refs: DragRefs, draggingId: string | null, opts: Options, setters: DragSetters,
  reset: () => void, moveByKey: (id: string, delta: -1 | 1) => void,
) => (task: Task): DragHandleState => ({
  disabled: opts.disabled, dragging: draggingId === task.id,
  onPointerDown: (e) => {
    if (!shouldStartPointer(e, opts.disabled)) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    refs.active.current = { id: task.id, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, clientX: e.clientX, clientY: e.clientY, active: false, target: null };
  },
  onPointerMove: (e) => handlePointerMove(e, refs, setters),
  onPointerUp: (e) => handlePointerUp(e, refs.active, opts, reset),
  onPointerCancel: reset,
  onKeyDown: (e) => {
    if (e.key === 'ArrowUp') { e.preventDefault(); moveByKey(task.id, -1); }
    if (e.key === 'ArrowDown') { e.preventDefault(); moveByKey(task.id, 1); }
  },
});

const focusMovedHandle = (id: string) => {
  requestAnimationFrame(() => {
    const el = document.querySelector<HTMLButtonElement>(`[data-task-card="${id}"] .today-drag-handle`);
    el?.focus();
  });
};

const runKeyMove = (opts: Options, taskId: string, delta: -1 | 1) => {
  if (opts.disabled) return;
  const plan = computeKeyMove(opts.tasks, opts.sections, taskId, delta);
  if (!plan) return;
  opts.onKeyMove?.(plan);
  opts.onReorder(plan);
  focusMovedHandle(plan.movedId);
};

export const useTaskDrag = (opts: Options) => {
  const active = useRef<ActiveDrag | null>(null);
  const raf = useRef<number | null>(null);
  const refs: DragRefs = { active, raf };
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const reset = () => { stopAutoScroll(refs); active.current = null; setDraggingId(null); setDropTarget(null); };
  useEscapeCancel(draggingId, reset);
  useEffect(() => () => stopAutoScroll(refs), []);
  const moveByKey = (taskId: string, delta: -1 | 1) => runKeyMove(opts, taskId, delta);
  const bindHandle = makeHandleBinder(refs, draggingId, opts, { setDraggingId, setDropTarget }, reset, moveByKey);
  return { draggingId, dropTarget, bindHandle, moveByKey };
};
