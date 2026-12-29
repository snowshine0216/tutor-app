import { expect } from 'vitest';
import type { DiaryPutBody, DiaryPutReply, DiaryRange } from '../../web/src/diary/api';
import { createDiaryStore, type DiarySnapshot } from '../../web/src/diary/store';
import type { Task, Week } from '../../web/src/today/api';
import { makeApp, readDbTruth, type TestApp } from './calendar-parity-helpers';
import { indepTotals, isoMonday, isoRange, isoWeeks } from './calendar-stateful-dates';
import type { StatefulMods } from './calendar-stateful.helper';

export type ParityMods = StatefulMods & {
  activeTasks: (t: unknown, day: string) => readonly Task[];
  todayLine: (tasks: readonly Task[], diaryEmpty?: boolean) => string;
};

const waitReady = async (mods: ParityMods, todayStore: ReturnType<ParityMods['createTodayStore']>, diaryStore: ReturnType<typeof createDiaryStore>, anchor: string) => {
  const days = isoRange(anchor, 'month');
  for (let i = 0; i < 100 && mods.rangeLoadStatus(days, todayStore.snapshot(), diaryStore.snapshot()).status !== 'ready'; i += 1) {
    await new Promise((r) => setTimeout(r, 2));
  }
};
const httpErr = (status: number, body: { code?: string }) =>
  Object.assign(new Error(body.code ?? 'http'), { status, code: body.code });

const makeStores = (mods: ParityMods, app: TestApp, first: string, failDiaryPut: () => boolean) => {
  const todayStore = mods.createTodayStore({
    get: async (f, t) => (await app.inject(`/api/tasks?from=${f}&to=${t}`)).json() as Week,
    put: async (i, d, p) => {
      const r = await app.inject({ method: 'PUT', url: `/api/tasks/${i}/days/${d}`, payload: p });
      if (r.statusCode >= 400) throw httpErr(r.statusCode, r.json()); return r.json() as Task;
    },
  }, first);
  const diaryStore = createDiaryStore({
    get: async (f, t) => (await app.inject(`/api/diary?from=${f}&to=${t}`)).json() as DiaryRange,
    put: async (d: string, b: DiaryPutBody) => {
      if (failDiaryPut()) throw httpErr(500, { code: 'net' });
      const r = await app.inject({ method: 'PUT', url: `/api/diary/${d}`, payload: b });
      if (r.statusCode >= 400) throw httpErr(r.statusCode, r.json()); return r.json() as DiaryPutReply;
    },
  }, first);
  return { todayStore, diaryStore };
};

const expectedBubble = (truth: ReturnType<typeof readDbTruth>, day: string, diaryEmpty: boolean) => {
  const t = truth(day);
  if (!t.total) return '今天没有任务。';
  if (t.done === t.total) return diaryEmpty ? '今天的任务都做完啦！来写日记吧。' : '今天的任务都做完啦！';
  return `今天有 ${t.total} 件事，已经做完 ${t.done} 件。`;
};

const assertRangeAndBubble = (
  mods: ParityMods, truth: ReturnType<typeof readDbTruth>, today: string, anchor: string, zoom: 'week' | 'month',
  ts: ReturnType<ParityMods['createTodayStore']>['snapshot'] extends () => infer R ? R : never,
  ds: DiarySnapshot, tag: string,
) => {
  const days = isoRange(anchor, zoom);
  expect(mods.rangeLoadStatus(days, ts, ds).status, tag).toBe('ready');
  const read = (d: string) => ({ ...mods.dayInfoFor(ts, ds, d), diaryText: '' });
  expect(mods.computeTotals(days, today, zoom, anchor, read), tag).toEqual(indepTotals(truth, days, today, zoom, anchor));
  const todayWeekReady = (ts.weeks[isoMonday(today)]?.load ?? 'loading') === 'ready';
  if (todayWeekReady) {
    const diaryEmpty = ds.weeks[isoMonday(today)]?.load === 'ready' && !(ds.entries[today]?.text.trim());
    expect(mods.todayLine(mods.activeTasks(ts, today), diaryEmpty), tag).toBe(expectedBubble(truth, today, diaryEmpty));
  }
};

const mutateMayAsParentAndOther = async (app: TestApp, todayStore: ParityMods['createTodayStore'] extends (...a: never[]) => infer R ? R : never) => {
  await app.inject({ method: 'POST', url: '/api/tasks', payload: { title: '跨月', subject: 'math', detail: '', repeat: 'daily', weekdays: [], startDay: '2024-05-01', endDay: null } });
  todayStore.refresh(); await new Promise((r) => setTimeout(r, 5));
  await app.inject({ method: 'POST', url: '/api/tasks', payload: { title: '二台', subject: 'math', detail: '', repeat: 'none', weekdays: [], startDay: '2024-05-08', endDay: null } });
  await app.inject({ method: 'PUT', url: '/api/diary/2024-05-07', payload: { text: '第二台', base: 0, writer: 'other', seq: 1 } });
};

const checkOffscreenParentAndRevisit = async (mods: ParityMods) => {
  const { app, db, close } = await makeApp();
  try {
    const { todayStore, diaryStore } = makeStores(mods, app, '2024-05-31', () => false);
    const may = isoWeeks(isoRange('2024-05-31', 'month')), jun = isoWeeks(isoRange('2024-06-30', 'month'));
    todayStore.show('2024-05-31'); diaryStore.show('2024-05-31');
    todayStore.watchWeeks(may); diaryStore.watchWeeks(may); await waitReady(mods, todayStore, diaryStore, '2024-05-31');
    todayStore.select('2024-06-30'); diaryStore.select('2024-06-30');
    todayStore.watchWeeks(jun); diaryStore.watchWeeks(jun); await waitReady(mods, todayStore, diaryStore, '2024-06-30');
    await mutateMayAsParentAndOther(app, todayStore);
    todayStore.select('2024-05-31'); diaryStore.select('2024-05-31');
    todayStore.watchWeeks(may); diaryStore.watchWeeks(may); await waitReady(mods, todayStore, diaryStore, '2024-05-31');
    assertRangeAndBubble(mods, readDbTruth(db), '2024-05-31', '2024-05-31', 'month', todayStore.snapshot(), diaryStore.snapshot(), 'revisit-may');
  } finally { await close(); }
};

const waitDiary = async (pred: () => boolean) => {
  for (let i = 0; i < 100 && !pred(); i += 1) await new Promise((r) => setTimeout(r, 2));
};

const checkFailedDiaryReloadAndLeave = async (mods: ParityMods) => {
  const { app, db, close } = await makeApp();
  try {
    let fail = true;
    const { todayStore, diaryStore } = makeStores(mods, app, '2024-05-31', () => fail);
    const may = isoWeeks(isoRange('2024-05-31', 'month'));
    todayStore.show('2024-05-31'); diaryStore.show('2024-05-31');
    todayStore.watchWeeks(may); diaryStore.watchWeeks(may); await waitReady(mods, todayStore, diaryStore, '2024-05-31');
    diaryStore.type('2024-05-31', '草稿', false); diaryStore.flush('2024-05-31');
    await waitDiary(() => diaryStore.snapshot().entries['2024-05-31']?.status === 'failed');
    await app.inject({ method: 'PUT', url: '/api/diary/2024-05-30', payload: { text: '第二台', base: 0, writer: 'other', seq: 1 } });
    todayStore.leave(); diaryStore.leave(); todayStore.show('2024-05-31'); diaryStore.show('2024-05-31');
    await waitDiary(() => diaryStore.snapshot().entries['2024-05-30']?.text === '第二台');
    expect(diaryStore.snapshot().entries['2024-05-31']?.text).toBe('草稿');
    fail = false; diaryStore.retry('2024-05-31');
    await waitDiary(() => diaryStore.snapshot().entries['2024-05-31']?.status === 'saved'); await waitReady(mods, todayStore, diaryStore, '2024-05-31');
    assertRangeAndBubble(mods, readDbTruth(db), '2024-05-31', '2024-05-31', 'month', todayStore.snapshot(), diaryStore.snapshot(), 'leave-diary-retry');
  } finally { await close(); }
};

export const runTargetedParityScenarios = async (mods: ParityMods) => {
  await checkOffscreenParentAndRevisit(mods);
  await checkFailedDiaryReloadAndLeave(mods);
  return 2;
};
