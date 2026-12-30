import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { day, deferred, task } from './fixtures.test-helper';
import { buildRequest, formFor } from './form';
import { DayAlreadySavedError, EDIT_ALREADY_SAVED_MSG, OnwardAlreadySavedError } from './parent-idempotency';
import { submitParentSave } from './parent-submit';
import { renderTask } from './render-task';
import { draftOf, makeAccess, makeStore, mountHook, nextDay, resp } from './t162-forms.helper';
import { reopenAndTypeC, seedFailedNotice, startSlowResubmit } from './t165-notice-running.helper';
import { unsavedItems } from './unsaved';
import { UnsavedNotice } from './UnsavedNotice';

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

const noop = () => undefined;
const baseHandlers = (openDisabled = false) => ({
  openParent: noop, dismissParent: noop, dismissGone: noop, dismissGoneNote: noop,
  retryEntry: noop, viewEntry: noop, retryPhoto: noop, dismissPhoto: noop, openDisabled,
});

const runLookOnly = async (isEdit: boolean) => {
  const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
  const store = makeStore(); store.show(day);
  await vi.waitFor(() => expect(store.snapshot().weeks[day]?.load).toBe('ready'));
  const notice = await seedFailedNotice(store, rt, fetchMock, isEdit, 'a');
  const { view, pending, saving } = startSlowResubmit(store, rt, fetchMock, isEdit, notice, 'b');
  await Promise.resolve();
  view.unmount();
  const back = mountHook(store, rt);
  back.render().openNotice(store.snapshot().parentNotices![0]!);
  expect(back.render().editor).toBeUndefined();
  if (isEdit) { back.render().open(day, task); expect(back.render().editor).toBeUndefined(); }
  expect(store.snapshot().savingNoticeKeys?.has(notice.key)).toBe(true);
  pending.resolve(resp(false, 500)); await saving;
  expect(store.snapshot().parentNotices).toMatchObject([{ key: notice.key, title: 'b', draft: { title: 'b' } }]);
  expect(store.snapshot().savingNoticeKeys?.has(notice.key)).toBe(false);
  back.unmount();
};

const runTypeCThenSettle = async (isEdit: boolean, succeeds: boolean) => {
  const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
  const store = makeStore(); store.show(day);
  await vi.waitFor(() => expect(store.snapshot().weeks[day]?.load).toBe('ready'));
  const notice = await seedFailedNotice(store, rt, fetchMock, isEdit, 'a');
  const { view, pending, saving } = startSlowResubmit(store, rt, fetchMock, isEdit, notice, 'b');
  await Promise.resolve();
  view.unmount();
  const { back, reopened } = reopenAndTypeC(store, rt, isEdit, notice.key, 'c');
  expect(reopened).toBe(false);
  pending.resolve(succeeds ? resp(true, 200, { id: isEdit ? task.id : 'added-1' }) : resp(false, 500));
  await saving;
  if (succeeds) expect(store.snapshot().parentNotices ?? []).toEqual([]);
  else expect(store.snapshot().parentNotices).toMatchObject([{ key: notice.key, title: 'b', draft: { title: 'b' } }]);
  expect(store.snapshot().savingNoticeKeys?.has(notice.key)).toBe(false);
  back.unmount();
};

const failEditAndRevert = async (view: ReturnType<typeof mountHook>, fetchMock: ReturnType<typeof vi.fn>) => {
  view.render().open(day, task);
  const changed = { ...formFor(day, task), title: 'a' };
  view.render().reportDraft(changed);
  fetchMock.mockResolvedValueOnce(resp(false, 500));
  await view.render().submit(buildRequest(changed, day, task).request!, false, changed);
  view.render().reportDraft(formFor(day, task));
  view.render().setDirty(false);
};

const checkOpenNoticeLeavesForm = async () => {
  const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
  const store = makeStore(); store.show(day);
  await vi.waitFor(() => expect(store.snapshot().weeks[day]?.load).toBe('ready'));
  const other = await seedFailedNotice(store, rt, fetchMock, false, '别的任务');
  store.select(day);
  const view = mountHook(store, rt);
  await failEditAndRevert(view, fetchMock);
  expect(store.snapshot().parentNotices?.find((n) => n.task?.id === task.id)).toBeUndefined();
  view.render().openNotice(other);
  expect(view.render().editor?.noticeKey).toBe(other.key);
  const kept = store.snapshot().parentNotices?.find((n) => n.task?.id === task.id);
  expect(kept).toBeDefined();
  expect(kept?.lastSubmitted).toBeDefined();
  view.unmount();
};

const releaseOutcomes: (() => Promise<{ id?: string }>)[] = [
  async () => ({ id: 'ok-1' }),
  async () => { throw new Error('boom'); },
  async () => { throw new OnwardAlreadySavedError(); },
  async () => { throw new DayAlreadySavedError(); },
  async () => { throw new OnwardAlreadySavedError(EDIT_ALREADY_SAVED_MSG); },
];

const checkKeyClearedAllOutcomes = async () => {
  const store = makeStore(); store.show(day);
  const d = draftOf('检查钥匙');
  const req = buildRequest(d, day).request!;
  for (const [i, send] of releaseOutcomes.entries()) {
    const key = `k-${i}`; const gate = deferred<{ id?: string }>(); const { access } = makeAccess(store);
    const run = submitParentSave(access, { key, day, request: req, deleting: false, draft: d }, () => gate.promise);
    expect(store.snapshot().savingNoticeKeys?.has(key)).toBe(true);
    send().then((v) => gate.resolve(v), (e) => gate.reject(e));
    await run;
    expect(store.snapshot().savingNoticeKeys?.has(key)).toBe(false);
  }
  const notice = { key: 'dup', day, title: '重复', deleting: false, missing: false, blocked: false, draft: d };
  store.addParentNotice(notice);
  const items = unsavedItems({ ...store.snapshot(), savingNoticeKeys: new Set(['dup']) }, undefined, undefined, notice);
  expect(items.filter((it) => it.kind === 'parent' && it.key === 'dup')).toHaveLength(1);
};

const checkNoticeTextAndDisabledButtons = () => {
  const store = makeStore(); store.show(day);
  const notice = { key: 'edit-k', day, title: 'a', deleting: false, missing: false, blocked: false, task, draft: { ...formFor(day, task), title: 'a' } };
  store.addParentNotice(notice);
  const savingState = { ...store.snapshot(), savingNoticeKeys: new Set(['edit-k']), lockedIds: new Set([task.id]) };
  const items = unsavedItems(savingState);
  expect(items).toMatchObject([{ kind: 'parent', key: 'edit-k', text: '「a」正在保存…', saving: true }]);
  const html = renderToStaticMarkup(<UnsavedNotice items={items} handlers={baseHandlers(false)} />);
  expect(html).toContain('「a」正在保存…');
  expect(html).not.toContain('没有保存好');
  expect(html.match(/disabled=""/g)?.length).toBe(2);
  const parent = { enabled: true, busy: false, editor: undefined } as unknown as Parameters<typeof renderTask>[4];
  const view = { state: savingState, store } as unknown as Parameters<typeof renderTask>[0];
  const check = { checkingDay: undefined, confirmTarget: undefined, open: noop, cancelConfirm: noop } as unknown as Parameters<typeof renderTask>[5];
  const cardHtml = renderToStaticMarkup(renderTask(view, {}, noop, task, parent, check, {} as Parameters<typeof renderTask>[6]));
  expect(cardHtml).toContain('disabled=""');
};

beforeEach(rt.clear);
afterEach(() => { vi.unstubAllGlobals(); });

describe('T165 / T162 reopened notice and running save', () => {
  it('keeps "b" and blocks 打开 and 修改 after a tab change when a reopened 修改 save fails', { meta: { guards: ['R397.27'] } }, () => runLookOnly(true));
  it('keeps "b" instead of letting "c" overwrite it when a reopened 修改 save fails', { meta: { guards: ['R397.28'] } }, () => runTypeCThenSettle(true, false));
  it('removes the notice instead of letting "c" overwrite it when a reopened 修改 save succeeds', { meta: { guards: ['R397.29'] } }, () => runTypeCThenSettle(true, true));
  it('keeps "b" and blocks 打开 after a tab change when a reopened 添加任务 save fails', { meta: { guards: ['R397.30'] } }, () => runLookOnly(false));
  it('keeps "b" instead of letting "c" overwrite it when a reopened 添加任务 save fails', { meta: { guards: ['R397.31'] } }, () => runTypeCThenSettle(false, false));
  it('removes the notice instead of letting "c" overwrite it when a reopened 添加任务 save succeeds', { meta: { guards: ['R397.32'] } }, () => runTypeCThenSettle(false, true));
  it('keeps the open form as a notice when 打开 opens another notice after reverting a lost-answer edit', { meta: { guards: ['R397.33'] } }, checkOpenNoticeLeavesForm);
  it('removes the running notice key after success, failure and already-stored refusals and never double-counts the open editor', { meta: { guards: ['R397.34'] } }, checkKeyClearedAllOutcomes);
  it('shows 正在保存… with disabled notice and 修改 buttons while a notice save is running', { meta: { guards: ['R397.35'] } }, checkNoticeTextAndDisabledButtons);
});
