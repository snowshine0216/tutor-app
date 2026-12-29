import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { deferred, day, task } from './fixtures.test-helper';
import { buildDelete, buildRequest, formFor, type FormDraft } from './form';
import { createTodayStore } from './store';
import { useParentTasks } from './useParentTasks';

type Cleanup = (() => void) | undefined;
const rt = vi.hoisted(() => ({
  states: [] as unknown[], refs: [] as { current: unknown }[],
  deps: [] as (unknown[] | undefined)[], cleanups: [] as Cleanup[],
  queued: [] as (() => void)[], s: 0, r: 0, e: 0,
}));

vi.mock('react', () => ({
  useState: <T,>(init: T | (() => T)) => {
    const k = rt.s++;
    if (!(k in rt.states)) rt.states[k] = typeof init === 'function' ? (init as () => T)() : init;
    return [rt.states[k] as T, (next: T | ((prev: T) => T)) => {
      rt.states[k] = typeof next === 'function' ? (next as (prev: T) => T)(rt.states[k] as T) : next;
    }] as const;
  },
  useRef: <T,>(init: T) => { rt.refs[rt.r] ??= { current: init }; return rt.refs[rt.r++] as { current: T }; },
  useEffect: (fn: () => void | (() => void), deps: unknown[]) => {
    const k = rt.e++;
    if (rt.deps[k] && !rt.deps[k]!.some((d, i) => d !== deps[i])) return;
    rt.deps[k] = deps;
    rt.queued.push(() => { rt.cleanups[k]?.(); const c = fn(); rt.cleanups[k] = typeof c === 'function' ? c : undefined; });
  },
}));

const nextDay = '2026-12-29';
const clearSlots = () => { rt.states.length = 0; rt.refs.length = 0; rt.deps.length = 0; rt.cleanups.length = 0; rt.queued.length = 0; };
const flushEffects = () => { const run = [...rt.queued]; rt.queued.length = 0; run.forEach((fn) => fn()); };
const mount = (store: ReturnType<typeof createTodayStore>) => {
  clearSlots();
  const render = () => { rt.s = 0; rt.r = 0; rt.e = 0; const api = useParentTasks(store); flushEffects(); return api; };
  return { render, unmount: () => { rt.cleanups.forEach((c) => c?.()); clearSlots(); } };
};
const draftOf = (title: string): FormDraft => ({ ...formFor(day), title });
const response = (ok: boolean, status = ok ? 200 : 500, id = 'new-1') =>
  ({ ok, status, json: async () => (ok ? { id } : { code: status === 404 ? 'not_found' : 'err' }) }) as Response;
const makeStore = () => createTodayStore({
  get: async (from) => ({ days: [{ day: from, tasks: [task] }, { day, tasks: [task] }, { day: nextDay, tasks: [task] }] }),
  put: async () => task,
}, day);

const settleHidden = async (fetchMock: ReturnType<typeof vi.fn>, status: number, isEdit: boolean) => {
  const store = makeStore();
  store.show(day);
  await Promise.resolve();
  const pending = deferred<Response>();
  fetchMock.mockReturnValueOnce(pending.promise);
  const view = mount(store);
  view.render().open(day, isEdit ? task : undefined);
  const draft = isEdit ? { ...formFor(day, task), detail: '新说明' } : draftOf('隐身后添加');
  const formReq = buildRequest(draft, day, isEdit ? task : undefined).request!;
  const saving = view.render().submit(formReq, false, draft);
  store.suspend();
  pending.resolve(response(false, status));
  await saving;
  store.show(nextDay);
  const after = view.render();
  view.unmount();
  return { store, after };
};

const checkRefusedAfterShown = async (store: ReturnType<typeof createTodayStore>, view: ReturnType<typeof mount>, fetchMock: ReturnType<typeof vi.fn>) => {
  fetchMock.mockResolvedValueOnce(response(false, 500));
  view.render().open(day);
  const d = draftOf('先填的');
  const req = { method: 'POST' as const, url: '/api/tasks', payload: { title: d.title, subject: d.subject, detail: d.detail, repeat: d.repeat, weekdays: d.weekdays, startDay: d.startDay, endDay: null } };
  await view.render().submit(req, false, d);
  expect(view.render().feedback?.text).toBe('没有保存好。请再试一次。');
  view.render().reportDraft(draftOf('失败后又改的'));
  store.suspend();
  store.show(nextDay);
  await Promise.resolve();
  expect(store.snapshot().parentNotices).toMatchObject([{ day, title: '失败后又改的', draft: { title: '失败后又改的' } }]);
};

const checkUnchangedAndManual = async (store: ReturnType<typeof createTodayStore>, view: ReturnType<typeof mount>) => {
  const countBefore = store.snapshot().parentNotices?.length ?? 0;
  view.render().open('2026-12-31');
  store.show('2027-01-01');
  await Promise.resolve();
  expect(view.render().editor).toBeUndefined();
  expect(store.snapshot().parentNotices?.length ?? 0).toBe(countBefore);
  view.render().open('2027-01-01');
  view.render().reportDraft({ ...formFor('2027-01-01'), title: '手动切走' });
  view.render().reset();
  store.select('2027-01-02');
  expect(store.snapshot().parentNotices?.some((n) => n.title === '手动切走')).toBe(false);
};

const checkDeleteAndDirty = async (store: ReturnType<typeof createTodayStore>, view: ReturnType<typeof mount>, fetchMock: ReturnType<typeof vi.fn>) => {
  fetchMock.mockResolvedValueOnce(response(false, 500));
  view.render().open(nextDay, task);
  await view.render().submit(buildDelete(task, nextDay, 'day'), true, formFor(nextDay, task));
  store.show('2026-12-30');
  await Promise.resolve();
  expect(store.snapshot().parentNotices?.find((n) => n.day === nextDay)).toMatchObject({ deleting: true, missing: false });
  view.render().open('2026-12-30');
  view.render().reportDraft({ ...formFor('2026-12-30'), title: '没点保存' });
  store.show('2026-12-31');
  await Promise.resolve();
  expect(store.snapshot().parentNotices?.find((n) => n.day === '2026-12-30')).toMatchObject({ title: '没点保存', deleting: false });
  await checkUnchangedAndManual(store, view);
};

beforeEach(clearSlots);
afterEach(() => { vi.unstubAllGlobals(); });

it('turns hidden, refused and dirty parent forms into notices when date moves on by itself',
  { meta: { guards: ['R387.21'] } }, async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    for (const [status, isEdit] of [[500, false], [500, true], [409, true]] as const) {
      const { store, after } = await settleHidden(fetchMock, status, isEdit);
      expect(store.snapshot().parentNotices).toMatchObject([{ day, missing: status === 409 }]);
      expect(after.editor).toBeUndefined();
      expect(after.feedback).toBeUndefined();
    }
    const store = makeStore();
    store.show(day);
    await Promise.resolve();
    const view = mount(store);
    await checkRefusedAfterShown(store, view, fetchMock);
    await checkDeleteAndDirty(store, view, fetchMock);
    view.unmount();
  });
