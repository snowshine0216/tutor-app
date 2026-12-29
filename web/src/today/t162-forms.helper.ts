import type { Task } from './api';
import { day, task } from './fixtures.test-helper';
import { formFor, type FormDraft } from './form';
import type { ParentFeedback, ParentSaveAccess } from './parent-submit';
import { createTodayStore } from './store';
import { useParentTasks } from './useParentTasks';

export const nextDay = '2026-12-29';

type HookRt = {
  idx: { s: number; r: number; e: number };
  cleanups: ((() => void) | undefined)[];
  clear: () => void;
  flush: () => void;
};

export const mountHook = (store: ReturnType<typeof createTodayStore>, rt: HookRt) => {
  rt.clear();
  const render = () => { rt.idx.s = 0; rt.idx.r = 0; rt.idx.e = 0; const api = useParentTasks(store); rt.flush(); return api; };
  return { render, unmount: () => { rt.cleanups.forEach((c) => c?.()); rt.clear(); } };
};

export const makeStore = (put: (id: string, d: string, patch: Partial<Task>) => Promise<Task> = async (_id, _d, p) => ({ ...task, ...p })) =>
  createTodayStore({ get: async (from) => ({ days: [{ day: from, tasks: [task] }, { day, tasks: [task] }, { day: nextDay, tasks: [task] }] }), put }, day);

export const resp = (ok: boolean, status = ok ? 200 : 500, body: unknown = ok ? { id: 'saved' } : { code: 'err' }) =>
  ({ ok, status, json: async () => body }) as Response;

export const draftOf = (title: string): FormDraft => ({ ...formFor(day), title });

export const findEl = (node: unknown, pred: (el: { type: unknown; props: Record<string, unknown> }) => boolean): { type: unknown; props: Record<string, unknown> } | undefined => {
  if (!node || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) { for (const c of node) { const hit = findEl(c, pred); if (hit) return hit; } return undefined; }
  const el = node as { type: unknown; props?: Record<string, unknown> };
  if (el.props && pred({ type: el.type, props: el.props })) return { type: el.type, props: el.props };
  return findEl(el.props?.children, pred);
};

export const makeAccess = (store: ReturnType<typeof createTodayStore>) => {
  const feedback: ParentFeedback[] = [];
  const close = () => undefined;
  const onBackgroundSettle = { calls: 0 };
  const access: ParentSaveAccess = {
    running: { current: false }, revision: { current: 0 }, mounted: { current: true },
    setBusy: () => undefined, setFeedback: (f) => feedback.push(f), close,
    onBackgroundSettle: () => { onBackgroundSettle.calls += 1; }, store,
  };
  return { access, feedback, onBackgroundSettle };
};
