import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TaskRequestError, type Task } from './api';
import { day, deferred, task } from './fixtures.test-helper';
import { buildRequest, formFor, type FormDraft } from './form';
import { ParentForm } from './ParentForm';
import { DAY_ALREADY_SAVED_MSG, DayAlreadySavedError } from './parent-idempotency';
import { submitParentSave } from './parent-submit';
import { draftOf, findEl, makeAccess, makeStore, mountHook, nextDay, resp } from './t162-forms.helper';
import { taskKey } from './writes';

const rt = vi.hoisted(() => {
  const states: unknown[] = []; const refs: { current: unknown }[] = [];
  const deps: (unknown[] | undefined)[] = []; const cleanups: ((() => void) | undefined)[] = [];
  const queued: (() => void)[] = []; const idx = { s: 0, r: 0, e: 0 };
  const useState = <T,>(init: T | (() => T)) => {
    const k = idx.s++; if (!(k in states)) states[k] = typeof init === 'function' ? (init as () => T)() : init;
    return [states[k] as T, (n: T | ((p: T) => T)) => { states[k] = typeof n === 'function' ? (n as (p: T) => T)(states[k] as T) : n; }] as const;
  };
  const useRef = <T,>(init: T) => { refs[idx.r] ??= { current: init }; return refs[idx.r++] as { current: T }; };
  const useEffect = (fn: () => void | (() => void), d?: unknown[]) => {
    const k = idx.e++; if (d && deps[k] && !deps[k]!.some((v, i) => v !== d[i])) return;
    deps[k] = d; queued.push(() => { cleanups[k]?.(); const c = fn(); cleanups[k] = typeof c === 'function' ? c : undefined; });
  };
  const clear = () => { states.length = 0; refs.length = 0; deps.length = 0; cleanups.length = 0; queued.length = 0; idx.s = 0; idx.r = 0; idx.e = 0; };
  const flush = () => { const run = [...queued]; queued.length = 0; run.forEach((fn) => fn()); };
  return { idx, cleanups, clear, flush, useState, useRef, useEffect };
});

vi.mock('react', async () => ({
  ...(await vi.importActual<typeof import('react')>('react')),
  useId: () => 'test-id', useState: rt.useState, useRef: rt.useRef, useEffect: rt.useEffect, useLayoutEffect: rt.useEffect,
}));

const checkChangedUuidRetry = async () => {
  const sent: { url: string; method: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    sent.push({ url, method: String(init?.method), body });
    if (sent.length === 1) return resp(false, 500);
    if (sent.length === 2 && body.title === '新标题') return resp(false, 400, { code: 'bad_request' });
    return resp(true, 200, { id: body.id ?? url.split('/').pop() });
  }));
  const store = makeStore(); store.show(day);
  const view = mountHook(store, rt); view.render().open(day);
  await view.render().submit(buildRequest(draftOf('旧标题'), day).request!, false, draftOf('旧标题'));
  const firstId = sent[0]!.body.id;
  await view.render().submit(buildRequest(draftOf('新标题'), day).request!, false, draftOf('新标题'));
  expect(sent[1]!.body.id).toBe(firstId);
  expect(sent.at(-1)).toMatchObject({ method: 'PATCH', url: `/api/tasks/${firstId}`, body: { title: '新标题' } });
  view.unmount();
};

const setupFailedNote = async (put: (id: string, d: string, patch: Partial<Task>) => Promise<Task>, first: ReturnType<typeof deferred<Task>>) => {
  const store = makeStore(put); store.show(day);
  await vi.waitFor(() => expect(store.snapshot().weeks[day]?.load).toBe('ready'));
  store.actions(day, task).type('note', '孩子备注'); store.actions(day, task).flush('note');
  first.reject(new TaskRequestError(500));
  await vi.waitFor(() => expect(store.snapshot().entries[taskKey(day, task.id)]?.status).toBe('failed'));
  return store;
};

const checkRetrySucceeds = async () => {
  const first = deferred<Task>(); const retryOk = deferred<Task>();
  const put = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(retryOk.promise);
  const store = await setupFailedNote(put, first);
  const fetchMock = vi.fn(async () => resp(true, 200, { id: task.id })); vi.stubGlobal('fetch', fetchMock);
  const view = mountHook(store, rt); view.render().open(day, task);
  const edit = { ...formFor(day, task), title: '改名' };
  const saving = view.render().submit(buildRequest(edit, day, task).request!, false, edit);
  await Promise.resolve(); expect(put).toHaveBeenCalledTimes(2);
  retryOk.resolve({ ...task, note: '孩子备注' }); await saving;
  expect(fetchMock).toHaveBeenCalledTimes(1); view.unmount();
};

const checkRetryFailsAndIme = async () => {
  const first = deferred<Task>(); const second = deferred<Task>();
  const store = await setupFailedNote(vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise), first);
  const fetchBlocked = vi.fn(); vi.stubGlobal('fetch', fetchBlocked);
  const view = mountHook(store, rt); view.render().open(day, task);
  const edit = { ...formFor(day, task), title: '改名' };
  const saving = view.render().submit(buildRequest(edit, day, task).request!, false, edit);
  await Promise.resolve(); second.reject(new TaskRequestError(500)); await saving;
  expect(fetchBlocked).not.toHaveBeenCalled();
  expect(view.render().feedback?.text).toBe('先把没保存的内容保存好。');
  expect(view.render().editor?.task?.id).toBe(task.id); view.unmount();
  const put2 = vi.fn(async (_id: string, _d: string, p: Partial<Task>) => ({ ...task, ...p }));
  const store2 = makeStore(put2); store2.show(day);
  store2.actions(day, task).compose('note'); store2.actions(day, task).type('note', 'wo', true);
  expect(await store2.waitForTask(task.id)).toBe(false); expect(put2).not.toHaveBeenCalled();
};

const checkHiddenVisibility = async () => {
  const store = makeStore(); store.show(day); store.suspend();
  const draft = draftOf('隐藏错误'); const a1 = makeAccess(store);
  await submitParentSave(a1.access, { key: 'err-1', day, request: buildRequest(draft, day).request!, deleting: false, draft }, async () => { throw new TaskRequestError(500); });
  expect(a1.feedback.some((f) => f.error)).toBe(false); expect(a1.onBackgroundSettle.calls).toBe(1);
  expect(store.snapshot().parentNotices?.find((n) => n.key === 'err-1')).toBeDefined();
  const a2 = makeAccess(store);
  await submitParentSave(a2.access, { key: 'ok-1', day, request: buildRequest(draft, day).request!, deleting: false, draft }, async () => ({ id: 'x' }));
  expect(a2.feedback.some((f) => f.text === '已保存。')).toBe(false); expect(a2.onBackgroundSettle.calls).toBe(1);
  const a3 = makeAccess(store); store.actions(day, task).compose('note'); store.actions(day, task).type('note', 'ni', true);
  await submitParentSave(a3.access, { key: 'blk-1', day, request: buildRequest(formFor(day, task), day, task).request!, deleting: false, draft: formFor(day, task), task }, async () => ({ id: task.id }));
  expect(a3.onBackgroundSettle.calls).toBe(1);
  expect(store.snapshot().parentNotices?.find((n) => n.key === 'blk-1')).toMatchObject({ blocked: true });
};

beforeEach(rt.clear);
afterEach(() => { vi.unstubAllGlobals(); });

describe('T162 parent form, retries, date limits and fault gaps', () => {
  it('refuses dates after 2099-12-31 at the form field', { meta: { guards: ['R397.10'] } }, () => {
    expect(buildRequest({ ...draftOf('超界'), startDay: '2100-01-01' }, day)).toHaveProperty('errors.startDay');
    expect(buildRequest({ ...draftOf('超界'), repeat: 'weekly', weekdays: [1], startDay: '9999-12-31' }, day)).toHaveProperty('errors.startDay');
    expect(buildRequest({ ...draftOf('超界'), repeat: 'daily', startDay: '2099-12-31', endDay: '2100-01-01' }, day)).toHaveProperty('errors.endDay');
    expect(buildRequest({ ...draftOf('合法'), repeat: 'none', startDay: '2099-12-31' }, day).request).toBeDefined();
  });
  it('keeps a client UUID across retries and updates the single task when changed after a lost answer', { meta: { guards: ['R397.6'] } }, checkChangedUuidRetry);
  it('retries a failed task save before saving the parent form, blocks if retry fails again, and never sends composing text', { meta: { guards: ['R397.7'] } }, async () => {
    await checkRetrySucceeds(); await checkRetryFailsAndIme();
  });
  it('keeps a 500-refused parent form on manual day change (leaveDay) with newest text and reopens via notice', { meta: { guards: ['R397.8'] } }, async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(resp(false, 500)));
    const store = makeStore(); store.show(day);
    const view = mountHook(store, rt); view.render().open(day);
    await view.render().submit(buildRequest(draftOf('第一次失败'), day).request!, false, draftOf('第一次失败'));
    view.render().reportDraft(draftOf('失败后新改')); view.render().leaveDay(nextDay); store.select(nextDay);
    const notice = store.snapshot().parentNotices?.[0];
    expect(notice).toMatchObject({ day, title: '失败后新改', draft: { title: '失败后新改' } });
    view.render().openNotice(notice!); expect(view.render().editor?.draft?.title).toBe('失败后新改'); view.unmount();
  });
  it('keeps a half-typed parent form as a notice when another form opens or 改好了 is tapped', { meta: { guards: ['R397.23'] } }, async () => {
    const store = makeStore(); store.show(day); const kept = () => store.snapshot().parentNotices ?? [];
    const view = mountHook(store, rt); const other = { ...task, id: 'other-task', title: '另一个' };
    await vi.waitFor(() => expect(store.snapshot().weeks[day]?.load).toBe('ready'));
    const opened = view.render(); opened.open(day, task); opened.reportDraft(formFor(day, task)); opened.open(day, other);
    expect(kept()).toEqual([]);
    opened.reportDraft({ ...formFor(day, other), title: '改了一半' }); opened.open(day, task);
    expect(kept()).toEqual([expect.objectContaining({ day, title: '改了一半', draft: expect.objectContaining({ title: '改了一半' }) })]);
    expect(view.render().editor?.task?.id).toBe(task.id);
    opened.reportDraft({ ...formFor(day, task), detail: '第 12 页' }); opened.toggle();
    expect(kept().map((n) => n.draft.detail)).toEqual([other.detail, '第 12 页']);
    expect(view.render().editor).toBeUndefined(); view.unmount();
  });
  it('calls reportDraft from ParentForm on mount and edits', { meta: { guards: ['R397.11'] } }, () => {
    const reportDraft = vi.fn();
    const parent = { editor: { day, openId: 1 }, busy: false, feedback: undefined, reportDraft, setDirty: vi.fn(), close: vi.fn(), submit: vi.fn() } as unknown as Parameters<typeof ParentForm>[0]['parent'];
    const tree1 = ParentForm({ day, parent }); rt.flush();
    expect(reportDraft).toHaveBeenCalledWith(expect.objectContaining({ title: '' }));
    const main = findEl(tree1, (el) => typeof el.type === 'function' && (el.type as { name?: string }).name === 'MainFields');
    (main!.props.update as (p: Partial<FormDraft>) => void)({ title: '家长改了标题' });
    rt.idx.s = 0; rt.idx.r = 0; rt.idx.e = 0; ParentForm({ day, parent }); rt.flush();
    expect(reportDraft).toHaveBeenLastCalledWith(expect.objectContaining({ title: '家长改了标题' }));
  });
  it('treats hidden page (visible false) as background in reportResult and reportError', { meta: { guards: ['R397.12'] } }, checkHiddenVisibility);
  it('closes an unchanged form without a prior try and resends reverted fields after an unconfirmed try', { meta: { guards: ['R397.22'] } }, async () => {
    const close1 = vi.fn(); const submit1 = vi.fn();
    const p1 = { editor: { day, task, openId: 1 }, busy: false, feedback: undefined, reportDraft: vi.fn(), setDirty: vi.fn(), close: close1, submit: submit1, currentSubmitted: () => undefined } as unknown as Parameters<typeof ParentForm>[0]['parent'];
    const t1 = ParentForm({ day, task, parent: p1 }); rt.flush();
    (t1.props as { onSubmit: (e: { preventDefault: () => void }) => void }).onSubmit({ preventDefault: () => {} });
    expect(close1).toHaveBeenCalledTimes(1); expect(submit1).not.toHaveBeenCalled();
    rt.clear();
    const close2 = vi.fn(); const submit2 = vi.fn();
    const last = { request: buildRequest({ ...formFor(day, task), title: '改了' }, day, task).request! };
    const p2 = { editor: { day, task, openId: 2 }, busy: false, feedback: undefined, reportDraft: vi.fn(), setDirty: vi.fn(), close: close2, submit: submit2, currentSubmitted: () => last } as unknown as Parameters<typeof ParentForm>[0]['parent'];
    const t2 = ParentForm({ day, task, parent: p2 }); rt.flush();
    (t2.props as { onSubmit: (e: { preventDefault: () => void }) => void }).onSubmit({ preventDefault: () => {} });
    expect(close2).not.toHaveBeenCalled();
    expect(submit2).toHaveBeenCalledWith(expect.objectContaining({ method: 'PATCH', payload: expect.objectContaining({ title: task.title }) }), false, expect.objectContaining({ title: task.title }));
    const store = makeStore(); store.show(day); const a = makeAccess(store);
    const req = buildRequest({ ...formFor(day, task), scope: 'onward', repeat: 'none' }, day, task).request!;
    await submitParentSave(a.access, { key: 'day-err', day, request: req, deleting: false, draft: formFor(day, task), task }, async () => { throw new DayAlreadySavedError(); });
    expect(a.feedback.at(-1)).toEqual({ text: DAY_ALREADY_SAVED_MSG, error: true });
  });
});
