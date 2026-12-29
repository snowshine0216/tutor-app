// Tiny hook runtime (state, refs, effects) so each mount gets fresh hook slots like leaving and reopening 今天.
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

const clearSlots = () => {
  rt.states.length = 0; rt.refs.length = 0; rt.deps.length = 0;
  rt.cleanups.length = 0; rt.queued.length = 0;
};
const flushEffects = () => {
  const run = [...rt.queued];
  rt.queued.length = 0;
  run.forEach((fn) => fn());
};
const mount = (store: ReturnType<typeof createTodayStore>) => {
  clearSlots();
  const render = () => { rt.s = 0; rt.r = 0; rt.e = 0; const api = useParentTasks(store); flushEffects(); return api; };
  const unmount = () => { rt.cleanups.forEach((c) => c?.()); clearSlots(); };
  return { render, unmount };
};

const draftOf = (title: string): FormDraft => ({ ...formFor(day), title });
const reqOf = (draft: FormDraft) => buildRequest(draft, day).request!;
const response = (ok: boolean, id = 'new-1') => ({ ok, status: ok ? 200 : 500, json: async () => ({ id }) }) as Response;
const makeStore = () => createTodayStore({ get: async () => ({ days: [{ day, tasks: [task] }] }), put: async () => task }, day);

const failAddAfterLeave = async (store: ReturnType<typeof createTodayStore>, draft: FormDraft, fetchMock: ReturnType<typeof vi.fn>) => {
  const pending = deferred<Response>();
  fetchMock.mockReturnValueOnce(pending.promise);
  const view = mount(store);
  view.render().open(day);
  const saving = view.render().submit(reqOf(draft), false, draft);
  view.unmount();
  pending.resolve(response(false));
  await saving;
};

beforeEach(clearSlots);
afterEach(() => { vi.unstubAllGlobals(); });

it('keeps separate failed add notices across remounts and removes only the one saved via 打开',
  { meta: { guards: ['R387.12'] } }, async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const store = makeStore();
    const first = draftOf('第一次添加');
    const second = draftOf('第二次添加');
    await failAddAfterLeave(store, first, fetchMock);
    await failAddAfterLeave(store, second, fetchMock);
    const notices = store.snapshot().parentNotices ?? [];
    expect(notices.map((n) => n.draft.title)).toEqual(['第一次添加', '第二次添加']);
    expect(new Set(notices.map((n) => n.key)).size).toBe(2);
    fetchMock.mockResolvedValueOnce(response(true, 'saved-1'));
    const view = mount(store);
    view.render().openNotice(notices[0]!);
    await view.render().submit(reqOf(notices[0]!.draft), false, notices[0]!.draft);
    view.unmount();
    expect((store.snapshot().parentNotices ?? []).map((n) => n.draft.title)).toEqual(['第二次添加']);
  });

const failEditAfterLeave = async (store: ReturnType<typeof createTodayStore>, draft: FormDraft, fetchMock: ReturnType<typeof vi.fn>) => {
  const pending = deferred<Response>();
  fetchMock.mockReturnValueOnce(pending.promise);
  const view = mount(store);
  view.render().open(day, task);
  const saving = view.render().submit(buildRequest(draft, day, task).request!, false, draft);
  view.unmount();
  pending.resolve(response(false));
  await saving;
};

const checkSeparateSecondEdit = async (store: ReturnType<typeof createTodayStore>, view: ReturnType<typeof mount>, fetchMock: ReturnType<typeof vi.fn>) => {
  const secondDraft = { ...formFor(day, task), detail: '另外的改动' };
  store.addParentNotice({ key: 'other-key', day, title: task.title, deleting: false, missing: false, blocked: false, task, draft: secondDraft });
  view.render().open(day, task);
  const active = view.render();
  fetchMock.mockResolvedValueOnce(response(true, task.id));
  await active.submit(buildRequest(active.editor!.draft!, day, task).request!, false, active.editor!.draft!);
  view.unmount();
  expect(store.snapshot().parentNotices).toHaveLength(1);
};

it('opens the kept draft on fresh 修改 and never overwrites or removes an unopened notice',
  { meta: { guards: ['R387.17'] } }, async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const store = makeStore();
    store.show(day);
    await Promise.resolve();
    await failEditAfterLeave(store, { ...formFor(day, task), detail: '第三单元生字' }, fetchMock);
    expect(store.snapshot().parentNotices).toHaveLength(1);
    const view = mount(store);
    view.render().open(day, task);
    const reopened = view.render();
    expect(reopened.editor?.draft?.detail).toBe('第三单元生字');
    expect(reopened.feedback?.text).toBe('上次没保存好的内容还在这里。');
    reopened.close();
    expect(store.snapshot().parentNotices).toHaveLength(1);
    await checkSeparateSecondEdit(store, view, fetchMock);
  });

it('keeps the notice with the newest text when a reopened draft fails again and is left',
  { meta: { guards: ['R387.18'] } }, async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const store = makeStore();
    store.show(day);
    await Promise.resolve();
    const first = draftOf('背古诗');
    await failAddAfterLeave(store, first, fetchMock);
    const notice = store.snapshot().parentNotices![0]!;
    fetchMock.mockResolvedValueOnce(response(false));
    const view = mount(store);
    view.render().openNotice(notice);
    const newest = draftOf('背古诗两首');
    await view.render().submit(reqOf(newest), false, newest);
    expect(view.render().feedback?.text).toBe('没有保存好。请再试一次。');
    view.unmount();
    expect(store.snapshot().parentNotices).toHaveLength(1);
    expect(store.snapshot().parentNotices![0]?.draft.title).toBe('背古诗两首');
  });
