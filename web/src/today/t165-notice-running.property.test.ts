import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Task } from './api';
import { day, deferred, task } from './fixtures.test-helper';
import { buildRequest, formFor } from './form';
import { createTodayStore } from './store';
import { draftOf, mountHook, nextDay, resp } from './t162-forms.helper';
import { isFormDirty } from './unsaved';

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

const makeRng = (seed: number) => {
  const box = { s: seed >>> 0 };
  return () => { box.s = (box.s * 1664525 + 1013904223) >>> 0; return box.s / 0x1_0000_0000; };
};

type Flight = { key: string; title: string; isEdit: boolean; resolve: (r: Response) => void };
type Env = {
  store: ReturnType<typeof createTodayStore>; view: ReturnType<typeof mountHook>;
  flights: Flight[]; pending: Promise<void>[]; server: Map<string, string>;
  expected: Map<string, string>; lost: Set<string>;
  seq: { n: number }; cur: { day: string; title: string };
};

const flushMicro = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
const titleOf = (editor: NonNullable<ReturnType<ReturnType<typeof mountHook>['render']>['editor']>) => editor.draft?.title ?? editor.task?.title ?? '';

const attachFetch = (env: Env, fetchMock: ReturnType<typeof vi.fn>) => {
  fetchMock.mockImplementation((_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { title?: string };
    const d = deferred<Response>();
    const snap = env.view.render();
    env.flights = [...env.flights, { key: snap.openEditorKey ?? 'unknown', title: String(body.title ?? ''), isEdit: Boolean(snap.editor?.task), resolve: d.resolve }];
    return d.promise;
  });
};

const makeEnv = async (fetchMock: ReturnType<typeof vi.fn>): Promise<Env> => {
  const store = createTodayStore({
    get: async (from) => ({ days: [{ day: from, tasks: [task] }, { day, tasks: [task] }, { day: nextDay, tasks: [task] }] }),
    put: async (_id: string, _d: string, p: Partial<Task>) => ({ ...task, ...p }),
  }, day);
  store.show(day);
  await flushMicro();
  const env: Env = {
    store, view: mountHook(store, rt), flights: [], pending: [], server: new Map([[task.id, task.title]]),
    expected: new Map(), lost: new Set(), seq: { n: 0 }, cur: { day, title: '' },
  };
  attachFetch(env, fetchMock);
  return env;
};

const checkInvariant = (env: Env, seed: number, step: number) => {
  const notices = env.store.snapshot().parentNotices ?? [];
  const keys = notices.map((n) => n.key);
  expect(new Set(keys).size, `seed ${seed} step ${step} dup notice`).toBe(keys.length);
  const api = env.view.render();
  for (const [key, text] of env.expected.entries()) {
    const kept = [...env.server.values()].includes(text)
      || (api.openEditorKey === key && env.cur.title === text)
      || env.flights.some((f) => f.key === key && f.title === text)
      || notices.some((n) => n.key === key && n.draft.title === text);
    expect(kept, `seed ${seed} step ${step} lost ${key}=${text}`).toBe(true);
  }
  for (const key of env.lost) {
    const tracked = api.openEditorKey === key || env.flights.some((f) => f.key === key) || notices.some((n) => n.key === key);
    expect(tracked, `seed ${seed} step ${step} dropped lost-answer ${key}`).toBe(true);
  }
};

const waitSettled = async (store: ReturnType<typeof createTodayStore>, key: string) => {
  for (let i = 0; i < 30 && store.snapshot().savingNoticeKeys?.has(key); i += 1) await Promise.resolve();
};

const settleOne = async (env: Env, rng: () => number) => {
  const idx = Math.floor(rng() * env.flights.length);
  const f = env.flights[idx]!;
  env.flights = env.flights.filter((_item, i) => i !== idx);
  const roll = rng();
  if (roll < 0.35) {
    env.server.set(f.isEdit ? task.id : f.key, f.title);
    env.lost.delete(f.key);
    if (env.expected.get(f.key) === f.title) env.expected.delete(f.key);
    f.resolve(resp(true, 200, { id: f.isEdit ? task.id : f.key }));
  }
  else if (roll < 0.7) f.resolve(resp(false, 500));
  else { env.server.set(f.isEdit ? task.id : f.key, f.title); env.lost.add(f.key); f.resolve(resp(false, 500)); }
  await waitSettled(env.store, f.key);
  await flushMicro();
};

const doType = (env: Env, api: ReturnType<ReturnType<typeof mountHook>['render']>, rng: () => number) => {
  if (!api.editor || api.busy) return;
  env.seq.n += 1;
  const title = rng() < 0.25 ? (api.editor.task ? api.editor.task.title : '') : `T${env.seq.n}`;
  const draft = api.editor.task ? { ...formFor(api.editor.day, api.editor.task), title } : { ...draftOf(title), startDay: api.editor.day };
  api.reportDraft(draft); api.setDirty(isFormDirty(draft, api.editor.day, api.editor.task));
  env.cur.title = title;
  if (!api.openEditorKey) return;
  const sent = api.currentSubmitted?.()?.request.payload as { title?: string } | undefined;
  const revertedLost = Boolean(sent?.title !== undefined && title !== sent.title);
  if (isFormDirty(draft, api.editor.day, api.editor.task) || revertedLost) env.expected.set(api.openEditorKey, title);
  else env.expected.delete(api.openEditorKey);
};

const doSubmit = async (env: Env, api: ReturnType<ReturnType<typeof mountHook>['render']>) => {
  if (!api.editor || api.busy) return;
  const draft = api.editor.task ? { ...formFor(api.editor.day, api.editor.task), title: env.cur.title || api.editor.task.title } : { ...draftOf(env.cur.title || '默认'), startDay: api.editor.day };
  const req = buildRequest(draft, api.editor.day, api.editor.task).request;
  if (!req) return;
  env.pending = [...env.pending, api.submit(req, false, draft)];
  await flushMicro();
};

const doOpenNotice = (env: Env, api: ReturnType<ReturnType<typeof mountHook>['render']>, rng: () => number) => {
  const notices = env.store.snapshot().parentNotices ?? [];
  if (!notices.length) return;
  const n = notices[Math.floor(rng() * notices.length)]!;
  const before = env.view.render().openEditorKey;
  api.openNotice(n);
  const after = env.view.render();
  if (after.openEditorKey !== before && after.editor) env.cur.title = titleOf(after.editor);
};

const doDismiss = (env: Env, api: ReturnType<ReturnType<typeof mountHook>['render']>, rng: () => number) => {
  const notices = env.store.snapshot().parentNotices ?? [];
  if (!notices.length) return;
  const n = notices[Math.floor(rng() * notices.length)]!;
  if (env.store.snapshot().savingNoticeKeys?.has(n.key)) return;
  env.store.dismissParentNotice(n.key); api.dismissOpen(n.key); env.expected.delete(n.key); env.lost.delete(n.key);
};

const stepHistory = async (env: Env, rng: () => number) => {
  const api = env.view.render();
  const action = Math.floor(rng() * 9);
  if (action === 0) {
    const beforeId = api.editor?.openId;
    api.open(env.cur.day, rng() < 0.5 ? task : undefined);
    const ed = env.view.render().editor;
    if (ed?.openId !== beforeId) env.cur.title = ed ? titleOf(ed) : '';
    return;
  }
  if (action === 1) { doType(env, api, rng); return; }
  if (action === 2) { await doSubmit(env, api); return; }
  if (action === 3) { if (env.flights.length) await settleOne(env, rng); return; }
  if (action === 4) { env.view.unmount(); env.view = mountHook(env.store, rt); return; }
  if (action === 5) { const next = env.cur.day === day ? nextDay : day; api.leaveDay(next); env.store.select(next); env.cur.day = next; return; }
  if (action === 6) { doOpenNotice(env, api, rng); return; }
  if (action === 7) { doDismiss(env, api, rng); return; }
  api.toggle();
};

beforeEach(rt.clear);
afterEach(() => { vi.unstubAllGlobals(); });

it('never drops the last typed or lost-answer text across 300 seeded histories', { meta: { guards: ['R397.36'] }, timeout: 10_000 }, async () => {
  const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
  for (let seed = 1; seed <= 300; seed += 1) {
    const rng = makeRng(seed);
    const env = await makeEnv(fetchMock);
    for (let s = 0; s < 16; s += 1) { await stepHistory(env, rng); checkInvariant(env, seed, s); }
    while (env.flights.length) await settleOne(env, rng);
    await Promise.all(env.pending);
    expect(env.store.snapshot().savingNoticeKeys?.size ?? 0).toBe(0);
    expect(env.store.snapshot().lockedIds?.size ?? 0).toBe(0);
    checkInvariant(env, seed, 99);
    env.view.unmount();
  }
});
