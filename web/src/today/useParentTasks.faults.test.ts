import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { deferred, day, task } from './fixtures.test-helper';
import { buildRequest, formFor, type FormDraft } from './form';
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
const reqOf = (draft: FormDraft) => buildRequest(draft, day).request!;
const response = (ok: boolean, status = ok ? 200 : 500, id = 'new-1') =>
  ({ ok, status, json: async () => (ok ? { id } : { code: 'err' }) }) as Response;
const makeStore = () => createTodayStore({
  get: async (from) => ({ days: [{ day: from, tasks: [task] }, { day, tasks: [task] }, { day: nextDay, tasks: [task] }] }),
  put: async () => task,
}, day);

const failLeft = async (store: ReturnType<typeof createTodayStore>, fetchMock: ReturnType<typeof vi.fn>, targetDay: string, draft: FormDraft, edit = false) => {
  const pending = deferred<Response>();
  fetchMock.mockReturnValueOnce(pending.promise);
  const view = mount(store);
  view.render().open(targetDay, edit ? task : undefined);
  const req = buildRequest(draft, targetDay, edit ? task : undefined).request!;
  const saving = view.render().submit(req, false, draft);
  view.unmount();
  pending.resolve(response(false, 500));
  await saving;
};

beforeEach(clearSlots);
afterEach(() => { vi.unstubAllGlobals(); });

it('keeps the old parent notice until the reopened submit receives a server answer',
  { meta: { guards: ['R387.24'] } }, async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const store = makeStore();
    store.show(day);
    await Promise.resolve();
    const draft = draftOf('延迟删除');
    await failLeft(store, fetchMock, day, draft);
    const retry = deferred<Response>();
    fetchMock.mockReturnValueOnce(retry.promise);
    const view = mount(store);
    view.render().openNotice(store.snapshot().parentNotices![0]!);
    const retrySave = view.render().submit(reqOf(draft), false, draft);
    expect(store.snapshot().parentNotices).toHaveLength(1);
    retry.resolve(response(true, 200, 'saved-1'));
    await retrySave;
    view.unmount();
    expect(store.snapshot().parentNotices).toEqual([]);
  });

it('keeps the newest text when a reopened form is blocked by unsaved task text',
  { meta: { guards: ['R387.25'] } }, async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const store = makeStore();
    store.show(day);
    await Promise.resolve();
    await failLeft(store, fetchMock, day, { ...formFor(day, task), detail: '旧说明' }, true);
    store.actions(day, task).compose('note');
    store.actions(day, task).type('note', 'ni', true);
    const view = mount(store);
    view.render().open(day, task);
    const newest = { ...formFor(day, task), detail: '新说明' };
    await view.render().submit(buildRequest(newest, day, task).request!, false, newest);
    expect(view.render().feedback?.text).toBe('先把没保存的内容保存好。');
    expect(store.snapshot().parentNotices).toMatchObject([{ blocked: true, draft: { detail: '新说明' } }]);
    view.unmount();
    expect(store.snapshot().parentNotices).toMatchObject([{ blocked: true, draft: { detail: '新说明' } }]);
  });

it('gives separate edit notices for one task distinct keys',
  { meta: { guards: ['R387.26'] } }, async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const store = makeStore();
    store.show(day);
    await Promise.resolve();
    await failLeft(store, fetchMock, day, { ...formFor(day, task), detail: '第一天' }, true);
    await failLeft(store, fetchMock, nextDay, { ...formFor(nextDay, task), detail: '第二天' }, true);
    const notices = store.snapshot().parentNotices ?? [];
    expect(notices.map((n) => n.draft.detail)).toEqual(['第一天', '第二天']);
    expect(new Set(notices.map((n) => n.key)).size).toBe(2);
  });
