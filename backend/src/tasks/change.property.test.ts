import { describe, expect, it } from 'vitest';
import { deleteTask, editTask, type TaskPatch, type TaskScope } from './change';
import { addDays, dayRange, hasRecord, isTaskOnDay, weekdaysToMask, type TaskDayRecord, type TaskRepeat, type TaskSeries, type TaskSubject } from './days';

const BASE = '2026-12-01';
const DAYS = dayRange(BASE, addDays(BASE, 119));
const SUBJS: readonly TaskSubject[] = ['chinese', 'math', 'english', 'other'];
const REPS: readonly TaskRepeat[] = ['none', 'daily', 'weekdays', 'weekly'];

type Rec = { done: boolean; minutes: number | null; difficulty: TaskDayRecord['difficulty']; note: string };
type Row = Omit<TaskSeries, 'id'> & { seriesId: string; rec: Rec; skipped: boolean };
type Naive = ReadonlyMap<string, readonly Row[]>;
type Real = { series: readonly TaskSeries[]; days: readonly TaskDayRecord[]; nextId: number; nextSort: number };
type State = { real: Real; naive: Naive; log: readonly string[] };
type Rng = { int: (n: number) => number; pick: <T,>(xs: readonly T[]) => T };

const makeRng = (seed: number): Rng => {
  const box = { s: seed >>> 0 };
  const next = () => { box.s = (Math.imul(box.s, 1664525) + 1013904223) >>> 0; return box.s / 0x100000000; };
  return { int: (n) => Math.floor(next() * n), pick: (xs) => xs[Math.floor(next() * xs.length)] };
};

const emptyRec = (): Rec => ({ done: false, minutes: null, difficulty: null, note: '' });
const recOf = (d: TaskDayRecord | undefined): Rec => d ? { done: d.done, minutes: d.minutes, difficulty: d.difficulty, note: d.note } : emptyRec();
const sortRows = (rows: readonly Row[]) => [...rows].sort((a, b) => (a.sort - b.sort) || a.seriesId.localeCompare(b.seriesId));
const toRow = (s: TaskSeries, rec: Rec, skipped = false): Row => ({ ...s, seriesId: s.id, rec, skipped });
const shown = (m: Naive) => DAYS.map((d) => [d, (m.get(d) ?? []).filter((r) => !r.skipped).map((r) => ({ id: r.seriesId, title: r.title, subject: r.subject, detail: r.detail, rec: r.rec }))]);
const beforeSnap = (m: Naive, day: string) => DAYS.filter((d) => d < day).map((d) => [d, (m.get(d) ?? []).filter((r) => !r.skipped).map((r) => [r.seriesId, r.rec])]);

const maskOf = (rng: Rng) => {
  const xs = [1, 2, 3, 4, 5, 6, 7].filter(() => rng.int(2) === 0);
  return weekdaysToMask(xs.length ? xs : [rng.int(7) + 1]);
};
const randRule = (rng: Rng, day: string) => {
  const repeat = rng.pick(REPS);
  return { repeat, weekdays: repeat === 'weekly' ? maskOf(rng) : 0, startDay: day, endDay: repeat !== 'none' && rng.int(2) === 0 ? addDays(day, rng.int(40)) : null };
};
const randPatch = (rng: Rng, cur: TaskSeries, day: string, scope: TaskScope): TaskPatch => {
  const base = { title: `t-${rng.int(100)}`, subject: rng.pick(SUBJS), detail: `d-${rng.int(20)}` };
  if (scope === 'day' || rng.int(2) === 0) return base;
  const repeat = rng.pick(REPS);
  const endDay = repeat === 'none' ? undefined : (rng.int(2) === 0 ? addDays(day, rng.int(50)) : null);
  return { ...base, repeat, ...(repeat === 'weekly' ? { weekdays: maskOf(rng) } : {}), ...(endDay !== undefined ? { endDay } : {}), ...(cur.repeat === 'none' && repeat === 'none' ? { startDay: day } : {}) };
};

const project = (real: Real): Naive => {
  const byKey = new Map(real.days.map((d) => [`${d.seriesId}:${d.day}`, d]));
  return new Map(DAYS.map((d) => {
    const items = real.series.filter((s) => isTaskOnDay(s, d, byKey.get(`${s.id}:${d}`))).map((s) => toRow(s, recOf(byKey.get(`${s.id}:${d}`))));
    return [d, sortRows(items)];
  }));
};

const checkStep = (real: Real, naive: Naive, prevBefore: unknown, guardDay: string, ctx: string) => {
  expect(shown(project(real)), ctx).toEqual(shown(naive));
  expect(beforeSnap(project(real), guardDay), `before ${guardDay}\n${ctx}`).toEqual(prevBefore);
  const seen = new Set<string>();
  real.days.filter((d) => hasRecord(d) && d.note.startsWith('rec-')).forEach((d) => {
    const sig = `${d.day}:${d.note}`;
    if (seen.has(sig)) throw new Error(`duplicate record ${sig}\n${ctx}`);
    seen.add(sig);
  });
};

const mapDays = (m: Naive, days: readonly string[], fn: (d: string, rows: readonly Row[]) => readonly Row[]): Naive =>
  new Map([...m].map(([d, rows]) => [d, days.includes(d) ? fn(d, rows) : rows]));

const naiveCreate = (m: Naive, s: TaskSeries) =>
  mapDays(m, DAYS.filter((d) => isTaskOnDay(s, d, undefined)), (_, rows) => sortRows([...rows, toRow(s, emptyRec())]));

const naiveRecord = (m: Naive, id: string, day: string, rec: Rec) =>
  mapDays(m, [day], (_, rows) => rows.map((r) => (r.seriesId === id ? { ...r, rec } : r)));

const naiveReplaceDay = (m: Naive, oldId: string, day: string, s: TaskSeries) =>
  mapDays(m, [day], (_, rows) => {
    const cur = rows.find((r) => r.seriesId === oldId && !r.skipped);
    return cur ? sortRows([...rows.map((r) => (r.seriesId === oldId ? { ...r, rec: emptyRec(), skipped: true } : r)), toRow(s, cur.rec)]) : rows;
  });

const naiveOnward = (m: Naive, oldId: string, fromDay: string, s: TaskSeries) =>
  mapDays(m, DAYS.filter((d) => d >= fromDay), (d, rows) => {
    const prev = rows.find((r) => r.seriesId === oldId);
    const others = rows.filter((r) => r.seriesId !== oldId);
    if (prev?.skipped) return sortRows([...others, toRow(s, prev.rec, true)]);
    const keepRec = prev !== undefined && hasRecord({ seriesId: oldId, day: d, ...prev.rec, skipped: false });
    return isTaskOnDay(s, d, undefined) || keepRec ? sortRows([...others, toRow(s, prev ? prev.rec : emptyRec())]) : others;
  });

const naiveMove = (m: Naive, s: TaskSeries, fromDay: string, toDay: string) => {
  const moved = (m.get(fromDay) ?? []).find((r) => r.seriesId === s.id && !r.skipped);
  if (!moved) return m;
  const cleared = mapDays(m, [fromDay], (_, rows) => rows.filter((r) => r.seriesId !== s.id));
  return DAYS.includes(toDay) ? mapDays(cleared, [toDay], (_, rows) => sortRows([...rows.filter((r) => r.seriesId !== s.id), toRow(s, moved.rec)])) : cleared;
};

const naiveDelete = (m: Naive, id: string, day: string, scope: TaskScope) => {
  if (scope === 'day') return mapDays(m, [day], (_, rows) => rows.map((r) => (r.seriesId === id ? { ...r, skipped: true } : r)));
  return mapDays(m, DAYS.filter((d) => d >= day), (d, rows) => rows.flatMap((r) => {
    if (r.seriesId !== id) return [r];
    return r.skipped || hasRecord({ seriesId: id, day: d, ...r.rec, skipped: false }) ? [{ ...r, skipped: true }] : [];
  }));
};

const pickVisible = (m: Naive, rng: Rng) => {
  const days = DAYS.filter((d) => (m.get(d) ?? []).some((r) => !r.skipped));
  if (!days.length) return undefined;
  const day = rng.pick(days);
  return { day, task: rng.pick((m.get(day) ?? []).filter((r) => !r.skipped)) };
};

const stepCreate = (st: State, rng: Rng): State => {
  const s: TaskSeries = { id: `s${st.real.nextId}`, title: `init-${st.real.nextId}`, subject: rng.pick(SUBJS), detail: '', ...randRule(rng, addDays(BASE, rng.int(60))), sort: st.real.nextSort };
  const real = { series: [...st.real.series, s], days: st.real.days, nextId: st.real.nextId + 1, nextSort: st.real.nextSort + 1 };
  const naive = naiveCreate(st.naive, s);
  const log = [...st.log, `create ${s.id} ${s.repeat} ${s.startDay}`];
  checkStep(real, naive, beforeSnap(st.naive, s.startDay), s.startDay, log.join(' | '));
  return { real, naive, log };
};

const stepRecord = (st: State, rng: Rng, pick: { day: string; task: Row }): State => {
  const rec: Rec = { done: rng.int(2) === 0, minutes: rng.int(2) === 0 ? rng.int(30) + 1 : null, difficulty: rng.int(2) === 0 ? 'right' : null, note: `rec-${st.real.nextId}-${rng.int(999)}` };
  const days = [...st.real.days.filter((d) => !(d.seriesId === pick.task.seriesId && d.day === pick.day)), { seriesId: pick.task.seriesId, day: pick.day, ...rec, skipped: false }];
  const real = { ...st.real, days, nextId: st.real.nextId + 1 };
  const naive = naiveRecord(st.naive, pick.task.seriesId, pick.day, rec);
  const log = [...st.log, `record ${pick.task.seriesId} ${pick.day}`];
  checkStep(real, naive, beforeSnap(st.naive, pick.day), pick.day, log.join(' | '));
  return { real, naive, log };
};

const stepEdit = (st: State, rng: Rng, pick: { day: string; task: Row }, scope: TaskScope): State => {
  const target = st.real.series.find((s) => s.id === pick.task.seriesId)!;
  const res = editTask(st.real.series, st.real.days, { id: target.id, day: pick.day, scope, patch: randPatch(rng, target, pick.day, scope), newId: `s${st.real.nextId}` });
  if (!res.ok) return { ...st, log: [...st.log, `skip-edit ${target.id}`] };
  const nextS = res.series.find((s) => s.id === res.activeId)!;
  const real = { ...st.real, series: res.series, days: res.days, nextId: st.real.nextId + 1 };
  const from = target.repeat === 'none' || pick.day <= target.startDay ? target.startDay : pick.day;
  const naive = target.repeat !== 'none' && scope === 'day' ? naiveReplaceDay(st.naive, target.id, pick.day, nextS) : naiveOnward(st.naive, target.id, target.repeat === 'none' ? pick.day : from, nextS);
  const guardDay = target.repeat === 'none' || scope === 'day' ? pick.day : from;
  const log = [...st.log, `edit-${scope} ${target.id} ${pick.day}`];
  checkStep(real, naive, beforeSnap(st.naive, guardDay), guardDay, log.join(' | '));
  return { real, naive, log };
};

const stepMove = (st: State, rng: Rng): State => {
  const target = st.real.series.find((s) => s.repeat === 'none' && (st.naive.get(s.startDay) ?? []).some((r) => r.seriesId === s.id && !r.skipped));
  if (!target) return stepCreate(st, rng);
  const toDay = addDays(BASE, rng.int(100));
  const res = editTask(st.real.series, st.real.days, { id: target.id, day: target.startDay, scope: 'onward', patch: { startDay: toDay }, newId: `s${st.real.nextId}` });
  if (!res.ok) throw new Error(`move failed: ${res.code}`);
  const moved = res.series.find((s) => s.id === target.id)!;
  const real = { ...st.real, series: res.series, days: res.days, nextId: st.real.nextId + 1 };
  const naive = naiveMove(st.naive, moved, target.startDay, toDay);
  const guardDay = target.startDay < toDay ? target.startDay : toDay;
  const log = [...st.log, `move ${target.id} ${target.startDay}->${toDay}`];
  checkStep(real, naive, beforeSnap(st.naive, guardDay), guardDay, log.join(' | '));
  return { real, naive, log };
};

const stepDelete = (st: State, pick: { day: string; task: Row }, scope: TaskScope): State => {
  const res = deleteTask(st.real.series, st.real.days, { id: pick.task.seriesId, day: pick.day, scope });
  if (!res.ok) throw new Error(`delete failed: ${res.code}`);
  const real = { ...st.real, series: res.series, days: res.days };
  const naive = naiveDelete(st.naive, pick.task.seriesId, pick.day, scope);
  const log = [...st.log, `delete-${scope} ${pick.task.seriesId} ${pick.day}`];
  checkStep(real, naive, beforeSnap(st.naive, pick.day), pick.day, log.join(' | '));
  return { real, naive, log };
};

const runStep = (st: State, rng: Rng): State => {
  const pick = pickVisible(st.naive, rng);
  const op = pick ? rng.int(7) : 0;
  if (op === 0) return stepCreate(st, rng);
  if (op === 1) return stepRecord(st, rng, pick!);
  if (op === 2) return stepEdit(st, rng, pick!, 'day');
  if (op === 3) return stepEdit(st, rng, pick!, 'onward');
  if (op === 4) return stepDelete(st, pick!, 'day');
  if (op === 5) return stepDelete(st, pick!, 'onward');
  return stepMove(st, rng);
};

const runHistory = (seed: number) => {
  const rng = makeRng(seed);
  const init: State = { real: { series: [], days: [], nextId: 1, nextSort: 1 }, naive: new Map(DAYS.map((d) => [d, []])), log: [] };
  const steps = Array.from({ length: rng.int(12) + 1 });
  const box = { st: init };
  try {
    steps.forEach(() => { box.st = runStep(box.st, rng); });
  } catch (err) {
    throw new Error(`seed=${seed} steps=[${box.st.log.join('; ')}]\n${(err as Error).message}`);
  }
};

describe('task change property test against naive 120-day map model', () => {
  it('matches the naive model over 500 seeded random histories', () => {
    const start = Date.now();
    Array.from({ length: 500 }, (_, i) => runHistory(i + 1));
    expect(Date.now() - start).toBeLessThan(5000);
  });
});
