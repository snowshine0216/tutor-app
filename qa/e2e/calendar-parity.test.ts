import { describe, expect, it } from 'vitest';
import type { Task, Week } from '../../web/src/today/api';
import { createDiaryStore, type DiarySnapshot } from '../../web/src/diary/store';
import { addDays } from '../../web/src/today/days';
import { countedDays, rangeDays, weeksForDays, type CalendarZoom } from '../../web/src/calendar/dates';
import { int, makeApp, mulberry32, pick, randomStep, readDbTruth, type TestApp } from './calendar-parity-helpers';
import { runStatefulSeed, type StatefulMods } from './calendar-stateful.helper';
import { runTargetedParityScenarios, type ParityMods } from './calendar-stateful-scenarios';

type DayInfoLike = { day: string; tasks: readonly Task[]; hasDiary: boolean; diaryText: string };
type TotalsLike = { done: number; total: number; minutes: number; diaryDays: number; future: boolean };
type TodayStoreLike = {
  show: (today: string) => void; watchWeeks: (weeks: readonly string[]) => void;
  snapshot: () => unknown; actions: (day: string, task: Task) => { set: (patch: Partial<Task>) => void };
};
type WebMods = {
  createTodayStore: (api: { get: (f: string, t: string) => Promise<Week>; put: (i: string, d: string, p: Partial<Task>) => Promise<Task> }, first: string) => TodayStoreLike;
  dayInfoFor: (t: unknown, d: DiarySnapshot, day: string) => DayInfoLike;
  computeTotals: (days: readonly string[], today: string, zoom: CalendarZoom, anchor: string, read: (d: string) => DayInfoLike) => TotalsLike;
  rangeLoadStatus: (days: readonly string[], t: unknown, d: DiarySnapshot) => { status: string };
  activeTasks: (t: unknown, day: string) => readonly Task[];
  todayLine: (tasks: readonly Task[], diaryEmpty?: boolean) => string;
};

// Runtime URL avoids pulling web DOM types (via today/photo-state.ts) into qa's Node-only tsc.
const loadWebMods = async (): Promise<WebMods> => {
  const [storeMod, totalsMod, viewMod] = await Promise.all([
    import(new URL('../../web/src/today/store.ts', import.meta.url).href),
    import(new URL('../../web/src/calendar/totals.ts', import.meta.url).href),
    import(new URL('../../web/src/today/view.ts', import.meta.url).href),
  ]);
  return {
    createTodayStore: storeMod.createTodayStore, dayInfoFor: totalsMod.dayInfoFor,
    computeTotals: totalsMod.computeTotals, rangeLoadStatus: totalsMod.rangeLoadStatus,
    activeTasks: viewMod.activeTasks, todayLine: viewMod.todayLine,
  };
};

const waitUntil = async (fn: () => boolean) => {
  for (let i = 0; i < 50 && !fn(); i++) await new Promise((r) => setTimeout(r, 2));
  expect(fn()).toBe(true);
};

const makeStores = (web: WebMods, app: TestApp, today: string, gate?: Promise<void>) => ({
  todayStore: web.createTodayStore({
    get: async (f, t) => (await app.inject(`/api/tasks?from=${f}&to=${t}`)).json(),
    put: async (i, d, p) => { await gate; return (await app.inject({ method: 'PUT', url: `/api/tasks/${i}/days/${d}`, payload: p })).json(); },
  }, today),
  diaryStore: createDiaryStore({
    get: async (f, t) => (await app.inject(`/api/diary?from=${f}&to=${t}`)).json(),
    put: async (d, b) => { await gate; return (await app.inject({ method: 'PUT', url: `/api/diary/${d}`, payload: b })).json(); },
  }, today),
});

const expectedFor = (truth: ReturnType<typeof readDbTruth>, days: string[], today: string, zoom: CalendarZoom, anchor: string): TotalsLike => {
  const counted = countedDays(days, today, zoom, anchor);
  if (!counted.length) return { done: 0, total: 0, minutes: 0, diaryDays: 0, future: true };
  return counted.reduce((acc, d) => {
    const t = truth(d);
    return { done: acc.done + t.done, total: acc.total + t.total, minutes: acc.minutes + t.minutes, diaryDays: acc.diaryDays + Number(t.hasDiary), future: false };
  }, { done: 0, total: 0, minutes: 0, diaryDays: 0, future: false });
};

const checkRangeParity = async (web: WebMods, app: TestApp, truth: ReturnType<typeof readDbTruth>, anchor: string, today: string, zoom: CalendarZoom) => {
  const days = rangeDays(anchor, zoom);
  const { todayStore, diaryStore } = makeStores(web, app, today);
  todayStore.show(today); diaryStore.show(today);
  todayStore.watchWeeks(weeksForDays(days)); diaryStore.watchWeeks(weeksForDays(days));
  await waitUntil(() => web.rangeLoadStatus(days, todayStore.snapshot(), diaryStore.snapshot()).status === 'ready');
  const info = (d: string) => web.dayInfoFor(todayStore.snapshot(), diaryStore.snapshot(), d);
  for (const d of days) {
    const actual = info(d); const expected = truth(d);
    expect({ d, n: actual.tasks.length, ok: actual.tasks.filter((t) => t.done).length, diary: actual.hasDiary }).toEqual({ d, n: expected.total, ok: expected.done, diary: expected.hasDiary });
  }
  expect(web.computeTotals(days, today, zoom, anchor, info)).toEqual(expectedFor(truth, days, today, zoom, anchor));
};

const checkInFlightOptimistic = async (web: WebMods) => {
  const { app, db, close } = await makeApp();
  try {
    const created = (await app.inject({ method: 'POST', url: '/api/tasks', payload: { title: '口算', subject: 'math', detail: '', repeat: 'none', weekdays: [], startDay: '2026-12-28', endDay: null } })).json() as { id: string };
    const gate = Promise.withResolvers<void>();
    const { todayStore, diaryStore } = makeStores(web, app, '2026-12-28', gate.promise);
    const days = rangeDays('2026-12-28', 'month');
    todayStore.show('2026-12-28'); diaryStore.show('2026-12-28');
    todayStore.watchWeeks(weeksForDays(days)); diaryStore.watchWeeks(weeksForDays(days));
    await waitUntil(() => web.rangeLoadStatus(days, todayStore.snapshot(), diaryStore.snapshot()).status === 'ready');
    const task = web.dayInfoFor(todayStore.snapshot(), diaryStore.snapshot(), '2026-12-28').tasks.find((t) => t.id === created.id)!;
    todayStore.actions('2026-12-28', task).set({ done: true, minutes: 25 });
    diaryStore.type('2026-12-28', '刚写的日记', false); diaryStore.flush('2026-12-28');
    expect(web.computeTotals(days, '2026-12-28', 'month', '2026-12-28', (d) => web.dayInfoFor(todayStore.snapshot(), diaryStore.snapshot(), d))).toEqual({ done: 1, total: 1, minutes: 25, diaryDays: 1, future: false });
    gate.resolve();
    await waitUntil(() => readDbTruth(db)('2026-12-28').done === 1 && readDbTruth(db)('2026-12-28').hasDiary);
  } finally { await close(); }
};

const runRandomCase = async (web: WebMods, rand: () => number, baseDay: string) => {
  const { app, db, close } = await makeApp();
  try {
    let ids: string[] = []; const seq = { n: 0 };
    for (let i = 0; i < 40; i++) ids = await randomStep(app, rand, ids, baseDay, seq);
    const truth = readDbTruth(db); const today = addDays(baseDay, int(rand, 5, 65));
    for (let q = 0; q < 4; q++) await checkRangeParity(web, app, truth, addDays(baseDay, int(rand, 0, 75)), today, pick(rand, ['week', 'month'] as const));
  } finally { await close(); }
};

describe('calendar parity with real task and diary routes', () => {
  it('matches an independent SQLite count across seeded random weeks, months and in-flight saves', { meta: { guards: ['R396.9'] }, timeout: 20_000 }, async () => {
    const web = await loadWebMods();
    const rand = mulberry32(20261229);
    for (let run = 0; run < 40; run++) await runRandomCase(web, rand, '2026-11-25');
    await checkInFlightOptimistic(web);
  });

  it('keeps one store pair accurate across random views, edits, second device, failures, reordering, hide and midnight', { meta: { guards: ['R396.20'] }, timeout: 30_000 }, async () => {
    const web = await loadWebMods();
    const mods = web as unknown as StatefulMods;
    let ran = 0;
    for (let seed = 1; seed <= 30; seed += 1) { await runStatefulSeed(mods, seed); ran += 1; }
    expect(ran).toBe(30);
  });

  it('catches off-screen parent saves, revisited months after another device, failed diary reload on return and cat bubble', { meta: { guards: ['R396.34'] }, timeout: 20_000 }, async () => {
    const web = await loadWebMods();
    expect(await runTargetedParityScenarios(web as unknown as ParityMods)).toBe(2);
  });
});
