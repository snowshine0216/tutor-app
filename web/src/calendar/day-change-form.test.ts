import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createDiaryStore } from '../diary/store';
import { unsavedHandlers } from '../pages/today-handlers';
import { deferred, day, task } from '../today/fixtures.test-helper';
import { buildRequest, formFor, type FormDraft } from '../today/form';
import { createTodayStore } from '../today/store';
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

const nextDay = '2026-12-29';
const clearSlots = () => {
  rt.states.length = 0; rt.refs.length = 0; rt.deps.length = 0;
  rt.cleanups.length = 0; rt.queued.length = 0; rt.kept.clear();
};
const flushEffects = () => { const run = [...rt.queued]; rt.queued.length = 0; run.forEach((fn) => fn()); };
const draftOf = (d: string, patch: Partial<FormDraft> = {}): FormDraft => ({ ...formFor(d), ...patch });
const response = (ok: boolean, status = ok ? 200 : 500) =>
  ({ ok, status, json: async () => (ok ? { id: 'new-1' } : { code: 'err' }) }) as Response;
const makeStores = () => {
  const store = createTodayStore({
    get: async (from) => ({ days: [{ day: from, tasks: [task] }, { day, tasks: [task] }, { day: nextDay, tasks: [task] }] }),
    put: async () => task,
  }, day);
  const diary = createDiaryStore({
    get: async () => ({ days: [] }),
    put: async (d, b) => ({ day: d, text: b.text, version: 1, merged: false }),
  }, day);
  return { store, diary };
};

const mountAll = () => {
  clearSlots();
  const { store, diary } = makeStores();
  store.show(day);
  diary.show(day);
  const render = () => {
    rt.s = 0; rt.r = 0; rt.e = 0;
    const parent = useParentTasks(store);
    const view = { state: store.snapshot(), store };
    const diaryView = { state: diary.snapshot(), store: diary };
    const cal = useTodayView(view, diaryView, parent);
    const handlers = unsavedHandlers(view, diaryView, parent, () => undefined, cal);
    flushEffects();
    return { parent, cal, handlers };
  };
  return { store, diary, render, unmount: () => { rt.cleanups.forEach((c) => c?.()); clearSlots(); } };
};

const checkDirtyAndUnnamed = (env: ReturnType<typeof mountAll>) => {
  let app = env.render();
  app.parent.open(day);
  app.parent.reportDraft(draftOf(day, { title: '跨月任务' }));
  app.cal.onZoom('month');
  env.render().cal.onShift(1);
  expect(env.store.snapshot().parentNotices).toMatchObject([{ day, title: '跨月任务', draft: { title: '跨月任务' } }]);
  expect(env.render().parent.editor).toBeUndefined();
  const d2 = env.store.snapshot().day;
  app = env.render();
  app.parent.open(d2);
  app.parent.reportDraft(draftOf(d2, { title: '   ', detail: '只改说明' }));
  app.cal.onSelectDay('2027-01-05');
  expect(env.store.snapshot().parentNotices?.find((n) => n.day === d2))
    .toMatchObject({ title: '新任务', draft: { detail: '只改说明' } });
};

const checkViewEntry = (env: ReturnType<typeof mountAll>) => {
  const cur = env.store.snapshot().day;
  const app = env.render();
  app.parent.open(cur);
  app.parent.reportDraft(draftOf(cur, { title: '去看看保留' }));
  app.handlers.viewEntry({ day: '2027-01-06', base: task });
  expect(env.store.snapshot().parentNotices?.some((n) => n.title === '去看看保留')).toBe(true);
};

const checkUnchangedAndButtons = (env: ReturnType<typeof mountAll>) => {
  const count = env.store.snapshot().parentNotices?.length ?? 0;
  let app = env.render();
  app.parent.open('2027-01-06');
  app.parent.reportDraft(draftOf('2027-01-06'));
  app.cal.onSelectDay('2027-01-07');
  expect(env.store.snapshot().parentNotices?.length).toBe(count);
  app = env.render(); app.parent.open('2027-01-07');
  app.parent.reportDraft(draftOf('2027-01-07', { title: '取消不留' }));
  app.parent.close();
  app = env.render(); app.parent.open('2027-01-07');
  app.parent.reportDraft(draftOf('2027-01-07', { title: '改好要留' }));
  app.parent.toggle();
  // Only 取消 throws typed text away. 改好了 dropped it too until the review of 8b4d8719 (F162.30).
  expect(env.store.snapshot().parentNotices?.some((n) => n.title === '取消不留')).toBe(false);
  expect(env.store.snapshot().parentNotices?.filter((n) => n.title === '改好要留').length).toBe(1);
};

const checkNoDuplicate = async (env: ReturnType<typeof mountAll>, fetchMock: ReturnType<typeof vi.fn>) => {
  const existing = env.store.snapshot().parentNotices![0]!;
  const before = env.store.snapshot().parentNotices!.length;
  let app = env.render();
  app.parent.openNotice(existing);
  app.parent.reportDraft({ ...existing.draft, title: '改过的通知' });
  app.cal.onSelectDay('2027-01-08');
  expect(env.store.snapshot().parentNotices?.length).toBe(before);
  expect(env.store.snapshot().parentNotices?.find((n) => n.key === existing.key)?.title).toBe('改过的通知');
  fetchMock.mockResolvedValueOnce(response(false, 500));
  app = env.render(); app.parent.open('2027-01-08');
  const refused = draftOf('2027-01-08', { title: '被拒任务' });
  await app.parent.submit(buildRequest(refused, '2027-01-08').request!, false, refused);
  env.render().cal.onSelectDay('2027-01-09');
  expect(env.store.snapshot().parentNotices?.filter((n) => n.title === '被拒任务').length).toBe(1);
};

const checkInFlight = async (env: ReturnType<typeof mountAll>, fetchMock: ReturnType<typeof vi.fn>) => {
  const countBeforeSave = env.store.snapshot().parentNotices!.length;
  const pending = deferred<Response>();
  fetchMock.mockReturnValueOnce(pending.promise);
  const app = env.render(); app.parent.open('2027-01-09');
  const saving = draftOf('2027-01-09', { title: '保存中任务' });
  const promise = app.parent.submit(buildRequest(saving, '2027-01-09').request!, false, saving);
  env.render().cal.onSelectDay('2027-01-10');
  expect(env.store.snapshot().parentNotices!.length).toBe(countBeforeSave);
  pending.resolve(response(true, 200));
  await promise;
  expect(env.store.snapshot().parentNotices!.length).toBe(countBeforeSave);
};

const checkAutoDayUnnamed = (env: ReturnType<typeof mountAll>) => {
  const cur = env.store.snapshot().today;
  env.store.select(cur);
  const app = env.render();
  app.parent.open(cur);
  app.parent.reportDraft(draftOf(cur, { title: '', detail: '午夜无名' }));
  env.store.show('2027-02-01');
  expect(env.store.snapshot().parentNotices?.find((n) => n.day === cur && n.draft.detail === '午夜无名')?.title).toBe('新任务');
};

beforeEach(clearSlots);
afterEach(() => { vi.unstubAllGlobals(); });

it('keeps dirty parent forms as notices on day changes without duplicates or blank titles',
  { meta: { guards: ['R396.21'] } }, async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const env = mountAll();
    try {
      checkDirtyAndUnnamed(env);
      checkViewEntry(env);
      checkUnchangedAndButtons(env);
      await checkNoDuplicate(env, fetchMock);
      await checkInFlight(env, fetchMock);
      checkAutoDayUnnamed(env);
    } finally {
      env.unmount();
    }
  });
