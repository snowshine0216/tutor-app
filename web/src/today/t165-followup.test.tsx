import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { day, deferred, task } from './fixtures.test-helper';
import { buildRequest, formFor } from './form';
import { draftOf, makeStore, mountHook, nextDay, resp } from './t162-forms.helper';
import { seedFailedNotice, startSlowResubmit } from './t165-notice-running.helper';
import { unsavedItems } from './unsaved';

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

const secondTask = { ...task, id: 'task-2', title: '别的任务' };

type Exit = 'openNotice' | 'openTask' | 'day' | 'week' | 'tab' | 'toggle';
const exits: Exit[] = ['openNotice', 'openTask', 'day', 'week', 'tab', 'toggle'];

const leaveBy = (
  exit: Exit,
  view: ReturnType<typeof mountHook>,
  store: ReturnType<typeof makeStore>,
  otherKey: string,
) => {
  if (exit === 'openNotice') { view.render().openNotice(store.snapshot().parentNotices!.find((n) => n.key === otherKey)!); return undefined; }
  if (exit === 'openTask') { view.render().open(day, secondTask); return undefined; }
  if (exit === 'day') { view.render().leaveDay(nextDay); store.select(nextDay); return undefined; }
  if (exit === 'week') return view.render().currentNotice();
  if (exit === 'tab') { view.unmount(); return undefined; }
  view.render().toggle(); return undefined;
};

const assertReverted = (isEdit: boolean, exit: Exit, noticeKey: string, stored?: ReturnType<typeof makeStore>['snapshot'] extends () => infer S ? S extends { parentNotices?: readonly (infer N)[] } ? N : never : never) => {
  expect(stored, `${isEdit ? 'edit' : 'add'} via ${exit}`).toBeDefined();
  expect(stored?.draft.title, `${isEdit ? 'edit' : 'add'} via ${exit}`).toBe(isEdit ? task.title : '');
  expect(stored?.title, `${isEdit ? 'edit' : 'add'} via ${exit}`).toBe(isEdit ? task.title : '新任务');
  expect(stored?.lastSubmitted, `${isEdit ? 'edit' : 'add'} via ${exit}`).toBeDefined();
  void noticeKey;
};

const setupReverted = async (isEdit: boolean, exit: Exit) => {
  const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
  const store = makeStore(); store.show(day);
  await vi.waitFor(() => expect(store.snapshot().weeks[day]?.load).toBe('ready'));
  const other = { key: 'other-n', day, title: '别的通知', deleting: false, missing: false, blocked: false, draft: draftOf('别的通知') };
  const notice = await seedFailedNotice(store, rt, fetchMock, isEdit, '新题');
  store.addParentNotice(other); store.select(day);
  const view = mountHook(store, rt);
  view.render().openNotice(notice);
  view.render().reportDraft(isEdit ? formFor(day, task) : draftOf(''));
  view.render().setDirty(false);
  const weekNotice = leaveBy(exit, view, store, other.key);
  assertReverted(isEdit, exit, notice.key, weekNotice ?? store.snapshot().parentNotices?.find((n) => n.key === notice.key));
  if (exit !== 'tab') view.unmount();
};

const checkUntouchedAndCancel = async () => {
  const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
  const store = makeStore(); store.show(day);
  await vi.waitFor(() => expect(store.snapshot().weeks[day]?.load).toBe('ready'));
  const flagged = { key: 'flag-1', day, title: task.title, deleting: true, missing: true, blocked: false, task, draft: formFor(day, task) };
  store.addParentNotice(flagged);
  const view = mountHook(store, rt);
  view.render().openNotice(flagged);
  view.render().reportDraft(formFor(day, task));
  view.render().toggle();
  expect(store.snapshot().parentNotices?.filter((n) => n.key === 'flag-1')).toEqual([flagged]);
  view.render().open(day);
  view.render().reportDraft(draftOf('取消丢弃'));
  view.render().close();
  expect(store.snapshot().parentNotices?.some((n) => n.title === '取消丢弃')).toBe(false);
  view.unmount();
};

const checkRunningTitle = async (isEdit: boolean, succeeds: boolean) => {
  const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
  const store = makeStore(); store.show(day);
  await vi.waitFor(() => expect(store.snapshot().weeks[day]?.load).toBe('ready'));
  const notice = await seedFailedNotice(store, rt, fetchMock, isEdit, 'A');
  const { view, pending, saving } = startSlowResubmit(store, rt, fetchMock, isEdit, notice, 'B');
  await Promise.resolve();
  view.unmount();
  const runningItems = unsavedItems(store.snapshot());
  expect(runningItems).toMatchObject([{ kind: 'parent', key: notice.key, text: '「B」正在保存…', saving: true }]);
  pending.resolve(succeeds ? resp(true, 200, { id: isEdit ? task.id : 'added-1' }) : resp(false, 500));
  await saving;
  if (succeeds) expect(unsavedItems(store.snapshot())).toEqual([]);
  else expect(unsavedItems(store.snapshot())).toMatchObject([{ kind: 'parent', key: notice.key, text: '「B」没有保存好。' }]);
};

beforeEach(rt.clear);
afterEach(() => { vi.unstubAllGlobals(); });

describe('T165 / T162 last follow-ups', () => {
  it('keeps reverted draft on lost-answer notice across all leaves for 修改 and 添加任务, leaves untouched notices intact, and 取消 discards', { meta: { guards: ['R397.44'] } }, async () => {
    for (const isEdit of [true, false]) {
      for (const exit of exits) { rt.clear(); vi.unstubAllGlobals(); await setupReverted(isEdit, exit); }
    }
    rt.clear(); vi.unstubAllGlobals();
    await checkUntouchedAndCancel();
  });

  it('names B while saving a reopened notice A edited to B, then B on failure and nothing on success', { meta: { guards: ['R397.45'] } }, async () => {
    for (const isEdit of [true, false]) {
      for (const succeeds of [false, true]) { rt.clear(); vi.unstubAllGlobals(); await checkRunningTitle(isEdit, succeeds); }
    }
  });
});
