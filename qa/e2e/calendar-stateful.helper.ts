import { expect } from 'vitest';
import type { DiaryPutBody, DiaryPutReply, DiaryRange } from '../../web/src/diary/api';
import { createDiaryStore, type DiarySnapshot } from '../../web/src/diary/store';
import type { Task, Week } from '../../web/src/today/api';
import { int, makeApp, mulberry32, pick, readDbTruth, type TestApp } from './calendar-parity-helpers';
import { indepTotals, isoAdd, isoMonday, isoRange, isoShiftMonth, isoWeeks } from './calendar-stateful-dates';

type QueuedCall = { run: () => void };
type TodayStoreLike = {
  show: (t: string) => void; suspend: () => void; leave: () => void; select: (d: string) => void;
  setDayShown: (v: boolean) => void; watchWeeks: (w: readonly string[]) => void; retryWeek: (w: string) => void;
  refresh: (a?: { id: string; day: string; scope: 'day' | 'onward' }) => void;
  snapshot: () => {
    day: string; today: string; visible: boolean; weeks: Record<string, { load: string; data?: Week }>;
    entries: Record<string, { day: string; base: Task; status: string }>;
  };
  actions: (day: string, task: Task) => {
    set: (p: Partial<Task>) => void; type: (f: 'note', v: string) => void; flush: () => void; retry: () => void;
  };
};
export type StatefulMods = {
  createTodayStore: (api: { get: (f: string, t: string) => Promise<Week>; put: (i: string, d: string, p: Partial<Task>) => Promise<Task> }, first: string) => TodayStoreLike;
  dayInfoFor: (t: unknown, d: DiarySnapshot, day: string) => { day: string; tasks: readonly Task[]; hasDiary: boolean };
  computeTotals: (days: readonly string[], today: string, zoom: 'day' | 'week' | 'month', anchor: string, read: (d: string) => { day: string; tasks: readonly Task[]; hasDiary: boolean; diaryText: string }) => unknown;
  rangeLoadStatus: (days: readonly string[], t: unknown, d: DiarySnapshot) => { status: string; failedTaskWeeks: string[]; failedDiaryWeeks: string[] };
  activeTasks?: (t: unknown, day: string) => readonly Task[];
  todayLine?: (tasks: readonly Task[], diaryEmpty?: boolean) => string;
};
type Env = {
  app: TestApp; rand: () => number; today: string; zoom: 'day' | 'week' | 'month'; hidden: boolean;
  seq: number; ids: string[]; queue: QueuedCall[]; inFlight: number; failRate: number; secondDeviceDirty: boolean;
  todayStore: TodayStoreLike; diaryStore: ReturnType<typeof createDiaryStore>;
  truth: () => ReturnType<typeof readDbTruth>;
};

const flushMicro = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); };
const httpErr = (status: number, body: { code?: string }) => Object.assign(new Error(body.code ?? 'http'), { status, code: body.code });
const enqueue = <T,>(env: Env, exec: () => Promise<T>): Promise<T> => new Promise((resolve, reject) => {
  const shouldFail = env.rand() < env.failRate;
  env.queue.push({ run: () => {
    if (shouldFail) { reject(Object.assign(new Error('net'), { status: 500 })); return; }
    env.inFlight += 1; void exec().then(resolve, reject).finally(() => { env.inFlight -= 1; });
  } });
});

const makeApi = (app: TestApp, ref: { current?: Env }) => ({
  today: {
    get: (f: string, t: string) => enqueue(ref.current!, async () => (await app.inject(`/api/tasks?from=${f}&to=${t}`)).json() as Week),
    put: (i: string, d: string, p: Partial<Task>) => enqueue(ref.current!, async () => {
      const r = await app.inject({ method: 'PUT', url: `/api/tasks/${i}/days/${d}`, payload: p });
      if (r.statusCode >= 400) throw httpErr(r.statusCode, r.json()); return r.json() as Task;
    }),
  },
  diary: {
    get: (f: string, t: string) => enqueue(ref.current!, async () => (await app.inject(`/api/diary?from=${f}&to=${t}`)).json() as DiaryRange),
    put: (d: string, b: DiaryPutBody) => enqueue(ref.current!, async () => {
      const r = await app.inject({ method: 'PUT', url: `/api/diary/${d}`, payload: b });
      if (r.statusCode >= 400) throw httpErr(r.statusCode, r.json()); return r.json() as DiaryPutReply;
    }),
  },
});

const createEnv = async (mods: StatefulMods, seed: number) => {
  const { app, db, close } = await makeApp();
  const ref: { current?: Env } = {};
  const api = makeApi(app, ref);
  const todayStore = mods.createTodayStore(api.today, '2026-12-20');
  const diaryStore = createDiaryStore(api.diary, '2026-12-20');
  const env: Env = {
    app, rand: mulberry32(seed), today: '2026-12-20', zoom: 'day', hidden: false, seq: 0, ids: [],
    queue: [], inFlight: 0, failRate: 0.15, secondDeviceDirty: false, todayStore, diaryStore, truth: () => readDbTruth(db),
  };
  ref.current = env; todayStore.show(env.today); diaryStore.show(env.today);
  return { env, close };
};

const waitInFlight = async (env: Env) => {
  for (let i = 0; i < 100 && env.inFlight > 0; i += 1) await new Promise((r) => setTimeout(r, 1));
  await flushMicro();
};
const drainQueue = async (env: Env, randomOrder: boolean) => {
  for (let i = 0; i < 60 && (env.queue.length || env.inFlight > 0); i += 1) {
    if (env.queue.length) env.queue.splice(randomOrder ? Math.floor(env.rand() * env.queue.length) : 0, 1)[0]!.run();
    await waitInFlight(env);
  }
};

const applyView = (env: Env, zoom: Env['zoom'], day = env.todayStore.snapshot().day) => {
  env.zoom = zoom;
  env.todayStore.setDayShown(zoom === 'day');
  if (day !== env.todayStore.snapshot().day) { env.todayStore.select(day); env.diaryStore.select(day); }
  const weeks = zoom === 'day' ? [] : isoWeeks(isoRange(day, zoom));
  env.todayStore.watchWeeks(weeks); env.diaryStore.watchWeeks(weeks);
};

const addRandomTask = async (env: Env, day: string, isOther: boolean) => {
  const repeat = pick(env.rand, ['none', 'daily', 'weekdays', 'weekly'] as const);
  const weekdays = repeat === 'weekly' ? [int(env.rand, 1, 7)] : [];
  const endDay = repeat !== 'none' && env.rand() < 0.5 ? isoAdd(day, int(env.rand, 2, 35)) : null;
  const res = await env.app.inject({ method: 'POST', url: '/api/tasks', payload: { title: `P${++env.seq}`, subject: 'math', detail: '', repeat, weekdays, startDay: day, endDay } });
  if (res.statusCode === 200) env.ids = [...env.ids, (res.json() as { id: string }).id];
  if (isOther) env.secondDeviceDirty = true; else env.todayStore.refresh();
};

const parentMutation = async (env: Env, isOther: boolean) => {
  const day = isoAdd(env.today, int(env.rand, -20, 40));
  if (env.rand() < 0.4 || !env.ids.length) { await addRandomTask(env, day, isOther); return; }
  const id = pick(env.rand, env.ids);
  const scope = pick(env.rand, ['day', 'onward'] as const);
  if (env.rand() < 0.6) await env.app.inject({ method: 'PATCH', url: `/api/tasks/${id}`, payload: { day, scope, title: `改${++env.seq}` } });
  else await env.app.inject({ method: 'POST', url: `/api/tasks/${id}/delete`, payload: { day, scope } });
  if (isOther) env.secondDeviceDirty = true; else env.todayStore.refresh({ id, day, scope });
};

const childAction = (env: Env) => {
  const ts = env.todayStore.snapshot();
  const tasks = ts.weeks[isoMonday(ts.day)]?.data?.days.find((r) => r.day === ts.day)?.tasks ?? [];
  if (tasks.length && env.rand() < 0.65) {
    const t = pick(env.rand, tasks);
    const row = env.todayStore.actions(ts.day, t);
    if (env.rand() < 0.5) row.set({ done: !t.done, minutes: int(env.rand, 5, 45) });
    else { row.type('note', `记${++env.seq}`); row.flush(); }
    return;
  }
  env.diaryStore.type(ts.day, `日${++env.seq}`, false);
  env.diaryStore.flush(ts.day);
};

const toggleVisibility = (env: Env) => {
  if (!env.hidden) {
    if (env.rand() < 0.5) { env.todayStore.leave(); env.diaryStore.leave(); }
    else { env.todayStore.suspend(); env.diaryStore.suspend(); }
    env.hidden = true; return;
  }
  env.todayStore.show(env.today); env.diaryStore.show(env.today); env.hidden = false; env.secondDeviceDirty = false;
};

const randomAction = async (env: Env) => {
  const r = env.rand();
  const day = env.todayStore.snapshot().day;
  if (r < 0.2) applyView(env, pick(env.rand, ['day', 'week', 'month'] as const), day);
  else if (r < 0.35) applyView(env, env.zoom, env.zoom === 'month' ? isoShiftMonth(day, pick(env.rand, [-1, 1] as const)) : isoAdd(day, pick(env.rand, [-7, 7, -1, 1] as const)));
  else if (r < 0.55) childAction(env);
  else if (r < 0.7) await parentMutation(env, false);
  else if (r < 0.8) await parentMutation(env, true);
  else if (r < 0.87 && env.queue.length) env.queue.splice(Math.floor(env.rand() * env.queue.length), 1)[0]!.run();
  else if (r < 0.94) toggleVisibility(env);
  else { env.today = isoAdd(env.today, 1); env.todayStore.show(env.today); env.diaryStore.show(env.today); env.hidden = false; env.secondDeviceDirty = false; }
};

const retryPending = (mods: StatefulMods, env: Env, days: readonly string[]) => {
  const ts = env.todayStore.snapshot();
  const ds = env.diaryStore.snapshot();
  Object.values(ts.entries).filter((e) => e.status === 'failed').forEach((e) => env.todayStore.actions(e.day, e.base).retry());
  Object.entries(ds.entries).filter(([, e]) => e.status === 'failed').forEach(([d]) => env.diaryStore.retry(d));
  const status = mods.rangeLoadStatus(days, ts, ds);
  status.failedTaskWeeks.forEach((w) => env.todayStore.retryWeek(w));
  status.failedDiaryWeeks.forEach((w) => env.diaryStore.retryWeek(w));
};

const assertParity = (mods: StatefulMods, env: Env, tag: string) => {
  const ts = env.todayStore.snapshot(); const ds = env.diaryStore.snapshot();
  const days = isoRange(ts.day, env.zoom);
  expect(mods.rangeLoadStatus(days, ts, ds).status, tag).toBe('ready');
  const truth = env.truth();
  const read = (d: string) => ({ ...mods.dayInfoFor(ts, ds, d), diaryText: '' });
  days.forEach((d) => {
    const a = read(d); const e = truth(d);
    expect({ d, n: a.tasks.length, ok: a.tasks.filter((t) => t.done).length, diary: a.hasDiary }, tag).toEqual({ d, n: e.total, ok: e.done, diary: e.hasDiary });
  });
  expect(mods.computeTotals(days, env.today, env.zoom, ts.day, read), tag).toEqual(indepTotals(truth, days, env.today, env.zoom, ts.day));
  if (mods.activeTasks && mods.todayLine && ts.weeks[isoMonday(env.today)]?.load === 'ready') {
    const td = truth(env.today), empty = ds.weeks[isoMonday(env.today)]?.load === 'ready' && !(ds.entries[env.today]?.text.trim());
    const want = !td.total ? '今天没有任务。' : td.done === td.total ? (empty ? '今天的任务都做完啦！来写日记吧。' : '今天的任务都做完啦！') : `今天有 ${td.total} 件事，已经做完 ${td.done} 件。`;
    expect(mods.todayLine(mods.activeTasks(ts, env.today), empty), tag).toBe(want);
  }
};
const settleAndAssert = async (mods: StatefulMods, env: Env, tag: string) => {
  const prevRate = env.failRate; env.failRate = 0;
  try {
    if (env.hidden) toggleVisibility(env);
    if (env.secondDeviceDirty) { env.todayStore.show(env.today); env.diaryStore.show(env.today); env.secondDeviceDirty = false; }
    for (let round = 0; round < 6; round += 1) {
      await drainQueue(env, true);
      const days = isoRange(env.todayStore.snapshot().day, env.zoom);
      retryPending(mods, env, days);
      await drainQueue(env, false);
      if (mods.rangeLoadStatus(days, env.todayStore.snapshot(), env.diaryStore.snapshot()).status === 'ready' && !env.queue.length) break;
    }
    assertParity(mods, env, tag);
  } finally { env.failRate = prevRate; }
};
export const runStatefulSeed = async (mods: StatefulMods, seed: number) => {
  const { env, close } = await createEnv(mods, seed);
  try {
    for (let step = 0; step < 30; step += 1) { await randomAction(env); await flushMicro(); if (step % 5 === 4) await settleAndAssert(mods, env, `seed=${seed} step=${step}`); }
    await settleAndAssert(mods, env, `seed=${seed} final`);
  } finally { await close(); }
};
