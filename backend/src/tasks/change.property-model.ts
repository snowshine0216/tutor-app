import { addDays, dayRange, weekdayOf, weekdaysToMask, type TaskDayRecord, type TaskRepeat, type TaskSeries, type TaskSubject } from './days';
import type { TaskPatch, TaskScope } from './change';

export const BASE = '2026-12-01';
export const DAYS = dayRange(BASE, addDays(BASE, 119));
export const SUBJS: readonly TaskSubject[] = ['chinese', 'math', 'english', 'other'];
const REPS: readonly TaskRepeat[] = ['none', 'daily', 'weekdays', 'weekly'];

export type Rec = { done: boolean; minutes: number | null; difficulty: TaskDayRecord['difficulty']; note: string; photos: readonly string[] };
export type Row = Omit<TaskSeries, 'id'> & { seriesId: string; rec: Rec; skipped: boolean };
export type Naive = ReadonlyMap<string, readonly Row[]>;
type PhotoRow = { seriesId: string; day: string; file: string };
export type Real = { series: readonly TaskSeries[]; days: readonly TaskDayRecord[]; photos: readonly PhotoRow[]; nextId: number; nextSort: number };
export type Rng = { int: (n: number) => number; pick: <T,>(xs: readonly T[]) => T };

export const makeRng = (seed: number): Rng => {
  const box = { s: seed >>> 0 };
  const next = () => { box.s = (Math.imul(box.s, 1664525) + 1013904223) >>> 0; return box.s / 0x100000000; };
  return { int: (n) => Math.floor(next() * n), pick: (xs) => xs[Math.floor(next() * xs.length)] };
};

export const emptyRec = (): Rec => ({ done: false, minutes: null, difficulty: null, note: '', photos: [] });
export const hasRec = (r: Rec): boolean => r.done || r.minutes !== null || r.difficulty !== null || r.note.trim() !== '' || r.photos.length > 0;
export const recOf = (d: TaskDayRecord | undefined, photos: readonly string[] = []): Rec =>
  d ? { done: d.done, minutes: d.minutes, difficulty: d.difficulty, note: d.note, photos } : { ...emptyRec(), photos };
const sortRows = (rows: readonly Row[]) => [...rows].sort((a, b) => (a.sort - b.sort) || a.seriesId.localeCompare(b.seriesId));
const toRow = (s: TaskSeries, rec: Rec, skipped = false): Row => ({ ...s, seriesId: s.id, rec, skipped });
export const photosFor = (photos: readonly PhotoRow[], seriesId: string, day: string): string[] =>
  photos.filter((p) => p.seriesId === seriesId && p.day === day).map((p) => p.file);

// Standalone rule matcher for the naive model (does not call production helpers).
export const naiveMatches = (s: TaskSeries, day: string): boolean => {
  if (day < s.startDay) return false;
  if (s.endDay !== null && day > s.endDay) return false;
  if (s.repeat === 'none') return day === s.startDay;
  if (s.repeat === 'daily') return true;
  const wd = weekdayOf(day);
  return s.repeat === 'weekdays' ? wd <= 5 : (s.weekdays & (1 << (wd - 1))) !== 0;
};

const movePhotosDay = (acc: readonly PhotoRow[], op: Record<string, unknown>) => {
  const [fromS, fromD, toS, toD] = [String(op.fromSeriesId), String(op.fromDay), String(op.toSeriesId), String(op.toDay)];
  if (fromS === toS && fromD === toD) return acc;
  const moved = acc.filter((p) => p.seriesId === fromS && p.day === fromD).map((p) => ({ seriesId: toS, day: toD, file: p.file }));
  return [...acc.filter((p) => !(p.seriesId === fromS && p.day === fromD)), ...moved];
};

const applyOnePhotoOp = (acc: readonly PhotoRow[], op: { kind: string; [k: string]: unknown }): readonly PhotoRow[] => {
  if (op.kind === 'move_photos_day') return movePhotosDay(acc, op);
  if (op.kind === 'move_photos_onward') return acc.map((p) => (p.seriesId === op.fromSeriesId && p.day >= String(op.fromDay) && p.day !== op.excludeDay ? { ...p, seriesId: String(op.toSeriesId) } : p));
  if (op.kind === 'drop_photos_day') return acc.filter((p) => !(p.seriesId === op.seriesId && p.day === op.day));
  if (op.kind === 'drop_photos_onward') return acc.filter((p) => !(p.seriesId === op.seriesId && p.day >= String(op.fromDay)));
  return acc;
};

export const applyPhotoOps = (photos: readonly PhotoRow[], ops: readonly { kind: string; [k: string]: unknown }[]): readonly PhotoRow[] =>
  ops.reduce<readonly PhotoRow[]>(applyOnePhotoOp, photos);

export const factsFor = (real: Real, id: string, day: string, destDay?: string) => {
  const allDays = [...real.days.filter((d) => d.seriesId === id).map((d) => d.day), ...real.photos.filter((p) => p.seriesId === id).map((p) => p.day)];
  const earliestDay = allDays.reduce<string | null>((min, d) => (min === null || d < min ? d : min), null);
  const otherSet = new Set([
    ...real.days.filter((d) => d.seriesId === id && d.day !== day && !d.skipped).map((d) => d.day),
    ...real.photos.filter((p) => p.seriesId === id && p.day !== day).map((p) => p.day),
  ]);
  const destRecord = destDay && destDay !== day ? real.days.find((d) => d.seriesId === id && d.day === destDay) : undefined;
  return { earliestDay, otherActiveLines: otherSet.size, targetHasPhoto: photosFor(real.photos, id, day).length > 0, destRecord, destHasPhoto: destDay && destDay !== day ? photosFor(real.photos, id, destDay).length > 0 : false };
};

export const project = (real: Real): Naive => {
  const byKey = new Map(real.days.map((d) => [`${d.seriesId}:${d.day}`, d]));
  return new Map(DAYS.map((d) => {
    const items = real.series
      .filter((s) => !byKey.get(`${s.id}:${d}`)?.skipped && (naiveMatches(s, d) || hasRec(recOf(byKey.get(`${s.id}:${d}`), photosFor(real.photos, s.id, d)))))
      .map((s) => toRow(s, recOf(byKey.get(`${s.id}:${d}`), photosFor(real.photos, s.id, d))));
    return [d, sortRows(items)];
  }));
};

const maskOf = (rng: Rng) => {
  const xs = [1, 2, 3, 4, 5, 6, 7].filter(() => rng.int(2) === 0);
  return weekdaysToMask(xs.length ? xs : [rng.int(7) + 1]);
};

export const randRule = (rng: Rng, day: string) => {
  const repeat = rng.pick(REPS);
  return { repeat, weekdays: repeat === 'weekly' ? maskOf(rng) : 0, startDay: day, endDay: repeat !== 'none' && rng.int(2) === 0 ? addDays(day, rng.int(40)) : null };
};

export const randPatch = (rng: Rng, cur: TaskSeries, day: string, scope: TaskScope, hasEarlier: boolean): TaskPatch => {
  const base = { title: `t-${rng.int(100)}`, subject: rng.pick(SUBJS), detail: `d-${rng.int(20)}` };
  if (scope === 'day' || rng.int(4) === 0) return base;
  const mode = rng.int(4);
  if (mode === 0) return { ...base, repeat: 'none' };
  if (mode === 1 && (cur.repeat === 'none' || (day <= cur.startDay && !hasEarlier))) {
    const startDay = addDays(day, rng.int(30));
    return { ...base, startDay, ...(cur.endDay !== null && cur.endDay < startDay ? { endDay: null } : {}) };
  }
  const repeat = rng.pick(REPS);
  const eff = cur.repeat !== 'none' && day <= cur.startDay ? cur.startDay : day;
  const endDay = repeat === 'none' ? undefined : (rng.int(2) === 0 ? addDays(eff, rng.int(50)) : null);
  return { ...base, repeat, ...(repeat === 'weekly' ? { weekdays: maskOf(rng) } : {}), ...(endDay !== undefined ? { endDay } : {}) };
};

const mapDays = (m: Naive, days: readonly string[], fn: (d: string, rows: readonly Row[]) => readonly Row[]): Naive =>
  new Map([...m].map(([d, rows]) => [d, days.includes(d) ? fn(d, rows) : rows]));

export const naiveCreate = (m: Naive, s: TaskSeries) =>
  mapDays(m, DAYS.filter((d) => naiveMatches(s, d)), (_, rows) => sortRows([...rows, toRow(s, emptyRec())]));
export const naiveRecord = (m: Naive, id: string, day: string, rec: Rec) =>
  mapDays(m, [day], (_, rows) => rows.map((r) => (r.seriesId === id ? { ...r, rec } : r)));

export const naiveReplaceDay = (m: Naive, oldId: string, day: string, destDay: string, s: TaskSeries) => {
  const cur = (m.get(day) ?? []).find((r) => r.seriesId === oldId && !r.skipped);
  if (!cur) return m;
  const skipped = mapDays(m, [day], (_, rows) => rows.map((r) => (r.seriesId === oldId ? { ...r, rec: emptyRec(), skipped: true } : r)));
  if (!DAYS.includes(destDay)) return skipped;
  const carried = hasRec({ ...cur.rec, photos: [] }) ? cur.rec : { ...emptyRec(), photos: cur.rec.photos };
  return mapDays(skipped, [destDay], (_, rows) => sortRows([...rows, toRow(s, carried)]));
};

export const naiveOnward = (m: Naive, oldId: string, fromDay: string, s: TaskSeries) =>
  mapDays(m, DAYS.filter((d) => d >= fromDay), (d, rows) => {
    const prev = rows.find((r) => r.seriesId === oldId);
    const others = rows.filter((r) => r.seriesId !== oldId);
    if (prev?.skipped) return sortRows([...others, toRow(s, prev.rec, true)]);
    return naiveMatches(s, d) || (prev !== undefined && hasRec(prev.rec)) ? sortRows([...others, toRow(s, prev ? prev.rec : emptyRec())]) : others;
  });

export const naiveMove = (m: Naive, s: TaskSeries, fromDay: string, toDay: string) => {
  const moved = (m.get(fromDay) ?? []).find((r) => r.seriesId === s.id && !r.skipped);
  if (!moved) return m;
  const cleared = mapDays(m, [fromDay], (_, rows) => rows.filter((r) => r.seriesId !== s.id));
  return DAYS.includes(toDay) ? mapDays(cleared, [toDay], (_, rows) => sortRows([...rows.filter((r) => r.seriesId !== s.id), toRow(s, moved.rec)])) : cleared;
};

export const naiveDelete = (m: Naive, realDays: readonly TaskDayRecord[], id: string, day: string, scope: TaskScope) => {
  if (scope === 'day') return mapDays(m, [day], (_, rows) => rows.map((r) => (r.seriesId === id ? { ...r, rec: { ...r.rec, photos: [] }, skipped: true } : r)));
  return mapDays(m, DAYS.filter((d) => d >= day), (d, rows) => rows.flatMap((r) => {
    if (r.seriesId !== id) return [r];
    return r.skipped || realDays.some((x) => x.seriesId === id && x.day === d) ? [{ ...r, rec: { ...r.rec, photos: [] }, skipped: true }] : [];
  }));
};
