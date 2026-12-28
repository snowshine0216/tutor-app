import { describe, expect, it } from 'vitest';
import { deleteTask, editTask, type TaskPatch, type TaskScope } from './change';
import {
  BASE, DAYS, SUBJS, applyPhotoOps, emptyRec, factsFor, hasRec, makeRng, naiveCreate, naiveDelete,
  naiveMatches, naiveMove, naiveOnward, naiveRecord, naiveReplaceDay, photosFor, project, randPatch,
  randRule, recOf, type Naive, type Real, type Rec, type Rng, type Row,
} from './change.property-model';
import { addDays, type TaskDayRecord, type TaskSeries } from './days';

type State = { real: Real; naive: Naive; log: readonly string[] };
type Picked = { day: string; task: Row };

const snapRow = (r: Row) => ({ id: r.seriesId, title: r.title, subject: r.subject, detail: r.detail, rec: r.rec });
const shown = (m: Naive) => DAYS.map((d) => [d, (m.get(d) ?? []).filter((r) => !r.skipped).map(snapRow)]);
const beforeSnap = (m: Naive, day: string) => DAYS.filter((d) => d < day).map((d) => [d, (m.get(d) ?? []).filter((r) => !r.skipped).map(snapRow)]);
const hasOtherVisible = (m: Naive, id: string, day: string) =>
  DAYS.some((d) => d !== day && (m.get(d) ?? []).some((r) => r.seriesId === id && !r.skipped));

const checkStep = (real: Real, naive: Naive, prevBefore: unknown, guardDay: string, ctx: string) => {
  expect(shown(project(real)), ctx).toEqual(shown(naive));
  expect(beforeSnap(project(real), guardDay), `before ${guardDay}\n${ctx}`).toEqual(prevBefore);
  const seen = new Set<string>();
  real.days.filter((d) => hasRec(recOf(d)) && d.note.startsWith('rec-')).forEach((d) => {
    const sig = `${d.day}:${d.note}`;
    if (seen.has(sig)) throw new Error(`duplicate record ${sig}\n${ctx}`);
    seen.add(sig);
  });
};

const pickAllVisible = (m: Naive): Picked[] =>
  DAYS.flatMap((d) => (m.get(d) ?? []).filter((r) => !r.skipped).map((task) => ({ day: d, task })));
const pickVisible = (m: Naive, rng: Rng): Picked | undefined => {
  const all = pickAllVisible(m);
  return all.length ? rng.pick(all) : undefined;
};
const pickRecorded = (m: Naive, rng: Rng): Picked | undefined => {
  const all = pickAllVisible(m);
  const outside = all.filter((p) => !naiveMatches({ ...p.task, id: p.task.seriesId }, p.day));
  if (outside.length) return rng.pick(outside);
  const recorded = all.filter((p) => hasRec(p.task.rec));
  return recorded.length && rng.int(4) !== 0 ? rng.pick(recorded) : (all.length ? rng.pick(all) : undefined);
};
const pickForRecord = (m: Naive, rng: Rng): Picked | undefined => {
  const all = pickAllVisible(m);
  if (!all.length) return undefined;
  const near = all.filter((p) => p.day <= addDays(p.task.startDay, 25));
  const pool = near.length ? near : all;
  const recIds = new Set(all.filter((p) => hasRec(p.task.rec)).map((p) => p.task.seriesId));
  const same = pool.filter((p) => recIds.has(p.task.seriesId) && !hasRec(p.task.rec));
  return same.length ? rng.pick(same) : rng.pick(pool);
};
const pickForOnwardShift = (m: Naive, rng: Rng): Picked | undefined => {
  const all = pickAllVisible(m);
  const recIds = new Set(all.filter((p) => hasRec(p.task.rec)).map((p) => p.task.seriesId));
  const starts = all.filter((p) => recIds.has(p.task.seriesId) && p.day === p.task.startDay && p.task.repeat !== 'none');
  return starts.length ? rng.pick(starts) : pickRecorded(m, rng);
};

const stepCreate = (st: State, rng: Rng): State => {
  const s: TaskSeries = { id: `s${st.real.nextId}`, title: `init-${st.real.nextId}`, subject: rng.pick(SUBJS), detail: '', ...randRule(rng, addDays(BASE, rng.int(60))), sort: st.real.nextSort };
  const real = { ...st.real, series: [...st.real.series, s], nextId: st.real.nextId + 1, nextSort: st.real.nextSort + 1 };
  const naive = naiveCreate(st.naive, s);
  const log = [...st.log, `create ${s.id} ${s.repeat} ${s.startDay}`];
  checkStep(real, naive, beforeSnap(st.naive, s.startDay), s.startDay, log.join(' | '));
  return { real, naive, log };
};

const buildRec = (rng: Rng, nextId: number, existing: TaskDayRecord | undefined, photos: readonly string[], mode: number): Rec =>
  mode === 1 ? recOf(existing, photos)
    : mode === 0 ? { ...emptyRec(), note: '   ', photos }
      : { done: rng.int(2) === 0, minutes: rng.int(2) === 0 ? rng.int(30) + 1 : null, difficulty: rng.int(2) === 0 ? 'right' : null, note: `rec-${nextId}-${rng.int(999)}`, photos };

const stepRecord = (st: State, rng: Rng, pick: Picked): State => {
  const mode = rng.int(6);
  const curPhotos = photosFor(st.real.photos, pick.task.seriesId, pick.day);
  const nextPhotos = (mode === 1 || mode === 2) && curPhotos.length < 6 ? [...curPhotos, `p-${st.real.nextId}`] : curPhotos;
  const existing = st.real.days.find((d) => d.seriesId === pick.task.seriesId && d.day === pick.day);
  const rec = buildRec(rng, st.real.nextId, existing, nextPhotos, mode);
  const photos = [...st.real.photos.filter((p) => !(p.seriesId === pick.task.seriesId && p.day === pick.day)), ...nextPhotos.map((file) => ({ seriesId: pick.task.seriesId, day: pick.day, file }))];
  const days = mode === 1 ? st.real.days : [...st.real.days.filter((d) => !(d.seriesId === pick.task.seriesId && d.day === pick.day)), { seriesId: pick.task.seriesId, day: pick.day, done: rec.done, minutes: rec.minutes, difficulty: rec.difficulty, note: rec.note, skipped: false }];
  const real = { ...st.real, days, photos, nextId: st.real.nextId + 1 };
  const naive = naiveRecord(st.naive, pick.task.seriesId, pick.day, rec);
  const log = [...st.log, `record ${pick.task.seriesId} ${pick.day}`];
  checkStep(real, naive, beforeSnap(st.naive, pick.day), pick.day, log.join(' | '));
  return { real, naive, log };
};

const applyNaiveEdit = (st: State, target: TaskSeries, nextS: TaskSeries, pick: Picked, scope: TaskScope, patch: TaskPatch): Naive => {
  if (target.repeat === 'none') {
    const destDay = patch.startDay ?? pick.day;
    const facts = factsFor(st.real, target.id, pick.day, destDay);
    const destBusy = destDay !== pick.day && (Boolean(facts.destRecord && hasRec(recOf(facts.destRecord))) || facts.destHasPhoto);
    const isMove = pick.day === target.startDay && facts.otherActiveLines === 0 && !hasOtherVisible(st.naive, target.id, pick.day) && !destBusy;
    if (isMove && nextS.repeat === 'none' && destDay !== pick.day) return naiveMove(st.naive, nextS, pick.day, destDay);
    return isMove ? naiveOnward(st.naive, target.id, pick.day, nextS) : naiveReplaceDay(st.naive, target.id, pick.day, destDay, nextS);
  }
  return scope === 'day' ? naiveReplaceDay(st.naive, target.id, pick.day, pick.day, nextS) : naiveOnward(st.naive, target.id, pick.day, nextS);
};

const chooseEditPatch = (real: Real, rng: Rng, target: TaskSeries, day: string, scope: TaskScope): TaskPatch => {
  const hasEarlier = real.days.some((d) => d.seriesId === target.id && d.day < day) || real.photos.some((p) => p.seriesId === target.id && p.day < day);
  const raw = randPatch(rng, target, day, scope, hasEarlier);
  const hasAnyRec = real.days.some((d) => d.seriesId === target.id && hasRec(recOf(d))) || real.photos.some((p) => p.seriesId === target.id);
  const patch = scope === 'onward' && target.repeat !== 'none' && day === target.startDay && !hasEarlier && hasAnyRec && rng.int(2) === 0
    ? { title: raw.title, subject: raw.subject, detail: raw.detail, startDay: addDays(target.startDay, 15 + rng.int(20)), ...(target.endDay !== null ? { endDay: null } : {}) } : raw;
  const dead = target.endDay !== null && target.endDay < target.startDay;
  if (scope === 'onward' && target.repeat === 'none' && patch.repeat !== undefined && patch.repeat !== 'none') return { ...patch, repeat: 'none', endDay: undefined, weekdays: undefined };
  return dead && patch.startDay === undefined ? { title: patch.title, subject: patch.subject, detail: patch.detail } : patch;
};

const stepEdit = (st: State, rng: Rng, pick: Picked, scope: TaskScope): State => {
  const target = st.real.series.find((s) => s.id === pick.task.seriesId)!;
  const patch = chooseEditPatch(st.real, rng, target, pick.day, scope);
  const res = editTask(st.real.series, st.real.days, { id: target.id, day: pick.day, scope, patch, newId: `s${st.real.nextId}`, facts: factsFor(st.real, target.id, pick.day, patch.startDay) });
  if (!res.ok) throw new Error(`unexpected edit refusal ${res.code} on ${target.id} ${pick.day} ${scope}`);
  const nextS = res.series.find((s) => s.id === res.activeId)!;
  const real = { ...st.real, series: res.series, days: res.days, photos: applyPhotoOps(st.real.photos, res.ops), nextId: st.real.nextId + 1 };
  const naive = applyNaiveEdit(st, target, nextS, pick, scope, patch);
  const log = [...st.log, `edit-${scope} ${target.id} ${pick.day} ${JSON.stringify(patch)}`];
  checkStep(real, naive, beforeSnap(st.naive, pick.day), pick.day, log.join(' | '));
  return { real, naive, log };
};

const stepMove = (st: State, rng: Rng): State => {
  const target = st.real.series.find((s) => s.repeat === 'none' && (st.naive.get(s.startDay) ?? []).some((r) => r.seriesId === s.id && !r.skipped));
  if (!target) return stepCreate(st, rng);
  const toDay = addDays(BASE, rng.int(100));
  const facts = factsFor(st.real, target.id, target.startDay, toDay);
  const res = editTask(st.real.series, st.real.days, { id: target.id, day: target.startDay, scope: 'onward', patch: { startDay: toDay }, newId: `s${st.real.nextId}`, facts });
  if (!res.ok) throw new Error(`move failed: ${res.code}`);
  const moved = res.series.find((s) => s.id === res.activeId)!;
  const real = { ...st.real, series: res.series, days: res.days, photos: applyPhotoOps(st.real.photos, res.ops), nextId: st.real.nextId + 1 };
  const destBusy = toDay !== target.startDay && (Boolean(facts.destRecord && hasRec(recOf(facts.destRecord))) || facts.destHasPhoto);
  const naive = facts.otherActiveLines > 0 || destBusy ? naiveReplaceDay(st.naive, target.id, target.startDay, toDay, moved) : naiveMove(st.naive, moved, target.startDay, toDay);
  const guardDay = target.startDay < toDay ? target.startDay : toDay;
  const log = [...st.log, `move ${target.id} ${target.startDay}->${toDay}`];
  checkStep(real, naive, beforeSnap(st.naive, guardDay), guardDay, log.join(' | '));
  return { real, naive, log };
};

const stepDelete = (st: State, pick: Picked, scope: TaskScope): State => {
  const res = deleteTask(st.real.series, st.real.days, { id: pick.task.seriesId, day: pick.day, scope, hasPhoto: photosFor(st.real.photos, pick.task.seriesId, pick.day).length > 0 });
  if (!res.ok) throw new Error(`delete failed: ${res.code}`);
  const real = { ...st.real, series: res.series, days: res.days, photos: applyPhotoOps(st.real.photos, res.ops) };
  const naive = naiveDelete(st.naive, st.real.days, pick.task.seriesId, pick.day, scope);
  const log = [...st.log, `delete-${scope} ${pick.task.seriesId} ${pick.day}`];
  checkStep(real, naive, beforeSnap(st.naive, pick.day), pick.day, log.join(' | '));
  return { real, naive, log };
};

const runStep = (st: State, rng: Rng): State => {
  const pick = pickVisible(st.naive, rng);
  const op = pick ? rng.int(10) : 0;
  if (op === 0) return stepCreate(st, rng);
  if (op === 1 || op === 2) return stepRecord(st, rng, pickForRecord(st.naive, rng)!);
  if (op === 3) return stepEdit(st, rng, pickRecorded(st.naive, rng)!, 'day');
  if (op === 4 || op === 5) return stepEdit(st, rng, pickForOnwardShift(st.naive, rng)!, 'onward');
  if (op === 6 || op === 7) return stepEdit(st, rng, pickRecorded(st.naive, rng)!, 'onward');
  if (op === 8) return stepDelete(st, pick!, rng.int(2) === 0 ? 'day' : 'onward');
  return stepMove(st, rng);
};

const runHistory = (seed: number) => {
  const rng = makeRng(seed);
  const init: State = { real: { series: [], days: [], photos: [], nextId: 1, nextSort: 1 }, naive: new Map(DAYS.map((d) => [d, []])), log: [] };
  const box = { st: init };
  try { Array.from({ length: rng.int(8) + 5 }).forEach(() => { box.st = runStep(box.st, rng); }); }
  catch (err) { throw new Error(`seed=${seed} steps=[${box.st.log.join('; ')}]\n${(err as Error).message}`); }
};

describe('task change property test against naive 120-day map model', () => {
  it('matches the naive model over 500 seeded random histories', () => {
    Array.from({ length: 500 }, (_, i) => runHistory(i + 1));
  }, 20_000);
});
