import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createDiaryStore } from '../diary/store';
import { unsavedHandlers } from '../pages/today-handlers';
import { day, task } from '../today/fixtures.test-helper';
import { buildRequest, formFor, type FormDraft } from '../today/form';
import { createTodayStore } from '../today/store';
import { unsavedItems } from '../today/unsaved';
import { useParentTasks } from '../today/useParentTasks';
import { useTodayView } from './useTodayView';

type Cleanup = (() => void) | undefined;
const rt = vi.hoisted(() => {
  const s = {
    states: [] as unknown[], refs: [] as { current: unknown }[],
    deps: [] as (unknown[] | undefined)[], cleanups: [] as Cleanup[],
    queued: [] as (() => void)[], kept: new Map<string, unknown>(),
    s: 0, r: 0, e: 0,
  };
  const hookEffect = (fn: () => void | (() => void), deps: unknown[]) => {
    const k = s.e++;
    if (s.deps[k] && !s.deps[k]!.some((d, i) => d !== deps[i])) return;
    s.deps[k] = deps;
    s.queued.push(() => { s.cleanups[k]?.(); const c = fn(); s.cleanups[k] = typeof c === 'function' ? c : undefined; });
  };
  return Object.assign(s, { hookEffect });
});

vi.mock('react', () => ({
  useState: <T,>(init: T | (() => T)) => {
    const k = rt.s++;
    if (!(k in rt.states)) rt.states[k] = typeof init === 'function' ? (init as () => T)() : init;
    return [rt.states[k] as T, (next: T | ((prev: T) => T)) => {
      rt.states[k] = typeof next === 'function' ? (next as (prev: T) => T)(rt.states[k] as T) : next;
    }] as const;
  },
  useRef: <T,>(init: T) => { rt.refs[rt.r] ??= { current: init }; return rt.refs[rt.r++] as { current: T }; },
  useEffect: rt.hookEffect,
  useLayoutEffect: rt.hookEffect,
}));

vi.mock('../keep', () => ({
  useKept: <T,>(key: string, init: T) => {
    const current = rt.kept.has(key) ? rt.kept.get(key) as T : init;
    return [current, (next: T | ((prev: T) => T)) => {
      rt.kept.set(key, typeof next === 'function' ? (next as (prev: T) => T)(rt.kept.has(key) ? rt.kept.get(key) as T : init) : next);
    }] as const;
  },
}));

const clearSlots = () => {
  rt.states.length = 0; rt.refs.length = 0; rt.deps.length = 0;
  rt.cleanups.length = 0; rt.queued.length = 0; rt.kept.clear();
};
const flushEffects = () => { const run = [...rt.queued]; rt.queued.length = 0; run.forEach((fn) => fn()); };
const draftOf = (d: string, patch: Partial<FormDraft> = {}): FormDraft => ({ ...formFor(d), ...patch });

const createStores = () => {
  const store = createTodayStore({ get: async (from) => ({ days: [{ day: from, tasks: [task] }] }), put: async () => task }, day);
  const diary = createDiaryStore({ get: async () => ({ days: [] }), put: async (d, b) => ({ day: d, text: b.text, version: 1, merged: false }) }, day);
  store.show(day); diary.show(day);
  return { store, diary };
};

const mountAll = () => {
  clearSlots();
  const { store, diary } = createStores();
  const render = () => {
    rt.s = 0; rt.r = 0; rt.e = 0;
    const parent = useParentTasks(store), view = { state: store.snapshot(), store }, diaryView = { state: diary.snapshot(), store: diary };
    const cal = useTodayView(view, diaryView, parent);
    const handlers = unsavedHandlers(view, diaryView, parent, () => undefined, cal);
    flushEffects();
    return { parent, cal, handlers };
  };
  return { store, diary, render, unmount: () => { rt.cleanups.forEach((c) => c?.()); } };
};

beforeEach(clearSlots);
afterEach(() => { vi.unstubAllGlobals(); });

it('keeps a changed or refused parent form as a notice when leaving the tab', { meta: { guards: ['R396.23'] } }, () => {
  const env = mountAll();
  const app = env.render();
  app.parent.open(day);
  app.parent.reportDraft(draftOf(day, { title: '周末读书' }));
  app.cal.onZoom('month');
  env.render();
  env.unmount();
  expect(env.store.snapshot().parentNotices).toMatchObject([{ day, title: '周末读书', draft: { title: '周末读书' } }]);
});

it('derives an open changed or refused parent form in week/month without losing it on 打开', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({ code: 'err' }) }));
  const env = mountAll();
  try {
    let app = env.render();
    app.parent.open(day);
    const refused = draftOf(day, { title: '周末读书' });
    app.parent.reportDraft(refused);
    await app.parent.submit(buildRequest(refused, day).request!, false, refused);
    app = env.render(); app.cal.onZoom('month'); app = env.render();
    const openNotice = app.parent.currentNotice();
    const items = unsavedItems(env.store.snapshot(), env.diary.snapshot().entries, undefined, openNotice);
    expect(items.filter((i) => i.kind === 'parent')).toMatchObject([{ kind: 'parent', text: '「周末读书」没有保存好。' }]);
  } finally { env.unmount(); }
});
