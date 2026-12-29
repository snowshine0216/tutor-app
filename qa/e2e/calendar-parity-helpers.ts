import { rmSync } from 'node:fs';
import { buildServer } from '../../backend/src/server';
import { openDb, type Db } from '../../backend/src/store/db';
import { testConfig } from '../../backend/src/test-config';
import { addDays, weekdayIndex } from '../../web/src/today/days';

export const mulberry32 = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
export const pick = <T,>(rand: () => number, list: readonly T[]) => list[Math.floor(rand() * list.length)]!;
export const int = (rand: () => number, min: number, max: number) => min + Math.floor(rand() * (max - min + 1));

type SeriesRow = { id: string; repeat: string; weekdays: number; start_day: string; end_day: string | null };
type DayRow = { series_id: string; day: string; done: number; minutes: number | null; difficulty: string | null; note: string; skipped: number };
type DiaryDbRow = { day: string; text: string };

const coversDay = (row: SeriesRow, day: string) => {
  if (day < row.start_day || (row.end_day && day > row.end_day)) return false;
  if (row.repeat === 'none') return day === row.start_day;
  if (row.repeat === 'daily') return true;
  const wd = weekdayIndex(day);
  return row.repeat === 'weekdays' ? wd < 5 : ((row.weekdays & (1 << wd)) !== 0);
};
const hasRecord = (row: DayRow) =>
  row.done === 1 || row.minutes !== null || row.difficulty !== null || row.note.trim().length > 0;

export const readDbTruth = (db: Db) => {
  const series = db.prepare('SELECT id, repeat, weekdays, start_day, end_day FROM task_series').all() as SeriesRow[];
  const rawDays = db.prepare('SELECT series_id, day, done, minutes, difficulty, note, skipped FROM task_days').all() as DayRow[];
  const dayRows = new Map(rawDays.map((r) => [`${r.series_id}|${r.day}`, r]));
  const rawDiaries = db.prepare('SELECT day, text FROM diary').all() as DiaryDbRow[];
  const diarySet = new Set(rawDiaries.filter((r) => r.text.trim().length > 0).map((r) => r.day));
  return (day: string) => {
    const active = series.flatMap((s) => {
      const rec = dayRows.get(`${s.id}|${day}`);
      if (rec?.skipped === 1) return [];
      return (rec && hasRecord(rec)) || coversDay(s, day) ? [rec] : [];
    });
    return {
      total: active.length, done: active.filter((r) => r?.done === 1).length,
      minutes: active.reduce((sum, r) => sum + (r?.minutes ?? 0), 0), hasDiary: diarySet.has(day),
    };
  };
};

export const makeApp = async () => {
  const db = openDb(':memory:');
  const config = testConfig({});
  const app = await buildServer({ db, config, pickBrain: () => ({ missing: 'X' }), brainFor: () => ({ missing: 'X' }) });
  return { app, db, close: async () => { await app.close(); db.close(); rmSync(config.dataDir, { recursive: true, force: true }); } };
};
export type TestApp = Awaited<ReturnType<typeof makeApp>>['app'];

const randomTaskPayload = (rand: () => number, baseDay: string, idx: number) => {
  const startDay = addDays(baseDay, int(rand, -10, 40));
  const repeat = pick(rand, ['none', 'daily', 'weekdays', 'weekly'] as const);
  const endDay = repeat !== 'none' && rand() < 0.5 ? addDays(startDay, int(rand, 1, 45)) : null;
  const baseDays = repeat === 'weekly' ? [1, 2, 3, 4, 5, 6, 7].filter(() => rand() < 0.4) : [];
  const weekdays = repeat === 'weekly' && !baseDays.length ? [int(rand, 1, 7)] : baseDays;
  return { title: `T${idx}`, subject: pick(rand, ['chinese', 'math', 'english', 'other'] as const), detail: '', repeat, weekdays, startDay, endDay };
};

const randomTaskMutation = async (app: TestApp, rand: () => number, id: string, day: string, seq: { n: number }) => {
  const op = rand();
  if (op < 0.5) await app.inject({ method: 'PUT', url: `/api/tasks/${id}/days/${day}`, payload: { done: rand() < 0.5, minutes: rand() < 0.7 ? int(rand, 1, 90) : null } });
  else if (op < 0.75) await app.inject({ method: 'PATCH', url: `/api/tasks/${id}`, payload: { day, scope: pick(rand, ['day', 'onward'] as const), title: `改${seq.n++}` } });
  else await app.inject({ method: 'POST', url: `/api/tasks/${id}/delete`, payload: { day, scope: pick(rand, ['day', 'onward'] as const) } });
};

export const randomStep = async (app: TestApp, rand: () => number, ids: string[], baseDay: string, seq: { n: number }): Promise<string[]> => {
  const op = rand();
  const day = addDays(baseDay, int(rand, 0, 75));
  if (op < 0.25 || !ids.length) {
    seq.n += 1;
    const res = await app.inject({ method: 'POST', url: '/api/tasks', payload: randomTaskPayload(rand, baseDay, seq.n) });
    return res.statusCode === 200 ? [...ids, (res.json() as { id: string }).id] : ids;
  }
  if (op < 0.45) {
    const text = rand() < 0.2 ? '   ' : `日记${seq.n++}`;
    const cur = (await app.inject({ method: 'GET', url: `/api/diary?from=${day}&to=${day}` })).json() as { days: { version: number }[] };
    await app.inject({ method: 'PUT', url: `/api/diary/${day}`, payload: { text, base: cur.days[0]?.version ?? 0, writer: 'w', seq: seq.n } });
    return ids;
  }
  await randomTaskMutation(app, rand, pick(rand, ids), day, seq);
  return ids;
};
