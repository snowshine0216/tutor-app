import { expect, it } from 'vitest';
import { openPhotoWorld } from '../photos/test-helpers';
import { addDays } from '../tasks/days';
import { img } from './task-photos-helpers';
import {
  B, BLANK_NOTES, DAYS, callRoute, checkGlobalInvariants, checkQuestionPhotosServed,
  dbAndDiskSnap, earlierOf, factsOf, makeRng, must, pickSkippedDay, seedQuestionPhoto, viewTasks,
  type FuzzCtx, type ShownTask,
} from './tasks-fuzz-helpers';

const hasSched = (p: Record<string, unknown>) =>
  p.repeat !== undefined || p.weekdays !== undefined || p.startDay !== undefined || p.endDay !== undefined;

const shownDaysOf = (rows: readonly ShownTask[], ids: ReadonlySet<string>) =>
  rows.filter((x) => ids.has(x.id)).map((x) => x.day).toSorted();

const checkPatchInvariants = (ctx: FuzzCtx, before: readonly ShownTask[], after: readonly ShownTask[], t: ShownTask, p: Record<string, unknown>, resId: string) => {
  must(JSON.stringify(factsOf(after)) === JSON.stringify(factsOf(before)), ctx, 'PATCH changed a record');
  const guardDay = typeof p.startDay === 'string' && p.startDay < t.day ? p.startDay : t.day;
  must(JSON.stringify(earlierOf(after, guardDay)) === JSON.stringify(earlierOf(before, guardDay)), ctx, 'PATCH changed earlier day');
  if (!hasSched(p)) {
    const beforeDays = shownDaysOf(before, new Set([t.id]));
    const afterDays = shownDaysOf(after, new Set([t.id, resId]));
    must(JSON.stringify(beforeDays) === JSON.stringify(afterDays), ctx, 'non-schedule PATCH changed shown days');
  }
  const row = ctx.w.db.prepare('SELECT repeat, start_day FROM task_series WHERE id = ?').get(resId) as { repeat: string; start_day: string };
  if (row.repeat === 'none') {
    must(after.some((a) => a.id === resId && a.day === row.start_day), ctx, `one-off ${resId} hidden on startDay ${row.start_day}`);
  } else if (!hasSched(p)) {
    must(after.some((a) => a.id === resId && a.day === t.day), ctx, `edited task ${resId} missing on ${t.day}`);
  }
};

const buildPatch = (ctx: FuzzCtx, t: ShownTask, scope: 'day' | 'onward'): Record<string, unknown> => {
  const p: Record<string, unknown> = { day: t.day, scope, title: `T${ctx.counter.k++}` };
  if (scope !== 'onward') return p;
  const m = ctx.r(6);
  const skipDay = pickSkippedDay(ctx.w, t.id, ctx.r);
  if (m === 0) p.startDay = skipDay && ctx.r(2) === 0 ? skipDay : addDays(t.day, ctx.r(26));
  if (m === 1) { p.repeat = 'none'; if (skipDay && ctx.r(2) === 0) p.startDay = skipDay; }
  if (m === 2) p.repeat = ['daily', 'weekdays'][ctx.r(2)];
  if (m === 3 && t.repeat !== 'none') p.endDay = addDays(t.day, ctx.r(8));
  if (m === 4) { delete p.title; }
  return p;
};

const stepPatch = async (ctx: FuzzCtx, before: readonly ShownTask[], t: ShownTask) => {
  const scope = ctx.r(2) === 0 ? 'day' : 'onward';
  const p = buildPatch(ctx, t, scope);
  const snap = dbAndDiskSnap(ctx.w);
  const res = await callRoute(ctx, 'PATCH', `/api/tasks/${t.id}`, p);
  if (res.statusCode >= 400) {
    must(dbAndDiskSnap(ctx.w) === snap, ctx, 'refused PATCH changed DB or disk');
    return;
  }
  const resId = String(res.json().id);
  const after = await viewTasks(ctx.w);
  checkPatchInvariants(ctx, before, after, t, p, resId);
  if (scope === 'day') {
    must(after.some((a) => a.day === t.day && a.title === p.title), ctx, 'day edit not visible');
    must(after.filter((a) => a.title === p.title).length === 1 || t.repeat === 'none', ctx, 'day edit leaked');
  }
};

const stepDelete = async (ctx: FuzzCtx, before: readonly ShownTask[], t: ShownTask, forcedScope?: 'day' | 'onward') => {
  const scope = forcedScope ?? (ctx.r(3) === 0 ? 'onward' : 'day');
  const res = await callRoute(ctx, 'POST', `/api/tasks/${t.id}/delete`, { day: t.day, scope });
  must(res.statusCode === 200, ctx, `delete refused ${res.statusCode}`);
  const after = await viewTasks(ctx.w);
  must(!after.some((a) => a.id === t.id && (scope === 'day' ? a.day === t.day : a.day >= t.day)), ctx, 'deleted task still shown');
  must(JSON.stringify(after.filter((a) => a.id !== t.id)) === JSON.stringify(before.filter((a) => a.id !== t.id)), ctx, 'delete touched another task');
  must(JSON.stringify(earlierOf(after, t.day)) === JSON.stringify(earlierOf(before, t.day)), ctx, 'delete changed earlier day');
};

const stepCreate = async (ctx: FuzzCtx) => {
  const repeat = ['none', 'daily', 'weekdays', 'weekly'][ctx.r(4)];
  const weekdays = repeat === 'weekly' ? [1 + ctx.r(3), 4 + ctx.r(3)] : [];
  await callRoute(ctx, 'POST', '/api/tasks', { title: `T${ctx.counter.k++}`, subject: 'math', repeat, weekdays, startDay: DAYS[ctx.r(DAYS.length)] });
};

const pickPutTarget = (ctx: FuzzCtx, near: readonly ShownTask[], fallback: ShownTask): ShownTask => {
  const early = near.filter((x) => x.repeat !== 'none' && x.day >= x.startDay && x.day <= addDays(x.startDay, 10));
  return early.length ? early[ctx.r(early.length)] : fallback;
};

const stepPut = async (ctx: FuzzCtx, t: ShownTask) => {
  if (ctx.r(3) === 0) {
    await callRoute(ctx, 'PUT', `/api/tasks/${t.id}/days/${t.day}`, { note: BLANK_NOTES[ctx.r(BLANK_NOTES.length)] });
    return;
  }
  await callRoute(ctx, 'PUT', `/api/tasks/${t.id}/days/${t.day}`, { done: ctx.r(2) === 0, note: `n${ctx.counter.k++}`, minutes: 1 + ctx.r(9) });
};

const stepPhoto = async (ctx: FuzzCtx, t: ShownTask, del: boolean) => {
  if (del) {
    if (t.photos.length) await callRoute(ctx, 'DELETE', `/api/tasks/${t.id}/days/${t.day}/photos/${t.photos[0].name}`);
    return;
  }
  const snap = dbAndDiskSnap(ctx.w);
  const res = await callRoute(ctx, 'POST', `/api/tasks/${t.id}/days/${t.day}/photos`, { image: img(16 + 8 * ctx.r(6)), mime: 'image/jpeg' });
  if (res.statusCode >= 400) must(dbAndDiskSnap(ctx.w) === snap, ctx, 'refused photo upload changed DB or disk');
};

const pickPatchTarget = (ctx: FuzzCtx, near: readonly ShownTask[], fallback: ShownTask): ShownTask => {
  const pre = near.filter((x) => x.day < x.startDay);
  if (pre.length && ctx.r(3) === 0) return pre[ctx.r(pre.length)];
  const starts = near.filter((x) => x.repeat !== 'none' && x.day === x.startDay);
  return starts.length && ctx.r(3) === 0 ? starts[ctx.r(starts.length)] : fallback;
};

const pickDeleteArg = (ctx: FuzzCtx, near: readonly ShownTask[], fallback: ShownTask): { target: ShownTask; scope?: 'onward' } => {
  const preIds = new Set(near.filter((x) => x.day < x.startDay).map((x) => x.id));
  const starts = near.filter((x) => preIds.has(x.id) && x.day === x.startDay);
  return starts.length && ctx.r(2) === 0 ? { target: starts[ctx.r(starts.length)], scope: 'onward' } : { target: fallback };
};

const runStep = async (ctx: FuzzCtx) => {
  const before = await viewTasks(ctx.w);
  const near = before.filter((x) => x.day <= addDays(B, 35));
  const op = near.length ? ctx.r(12) : 0;
  const t = near[ctx.r(near.length || 1)];
  if (op === 0) await stepCreate(ctx);
  else if (op <= 2) await stepPut(ctx, pickPutTarget(ctx, near, t));
  else if (op <= 4) await stepPhoto(ctx, t, false);
  else if (op === 5) await stepPhoto(ctx, t, true);
  else if (op <= 9) await stepPatch(ctx, before, pickPatchTarget(ctx, near, t));
  else { const d = pickDeleteArg(ctx, near, t); await stepDelete(ctx, before, d.target, d.scope); }
  await checkGlobalInvariants(ctx, await viewTasks(ctx.w));
};

const runSeed = async (seed: number, steps: number) => {
  const w = await openPhotoWorld();
  const ctx: FuzzCtx = { w, r: makeRng(seed), seed, log: [], counter: { k: 1 }, skippedRecs: new Set() };
  try {
    await seedQuestionPhoto(ctx, 16, true);
    await seedQuestionPhoto(ctx, 24, false);
    for (let i = 0; i < steps; i++) await runStep(ctx);
    await checkQuestionPhotosServed(ctx);
  } finally { await w.close(); }
};

it('preserves task, record and shared photo invariants over seeded HTTP/SQLite runs', { timeout: 60000 }, async () => {
  for (let seed = 1; seed <= 60; seed++) await runSeed(seed, 40);
  expect(true).toBe(true);
});
