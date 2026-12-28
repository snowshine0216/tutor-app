import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { World } from '../photos/test-helpers';
import { addDays, dayRange, hasRecord, type TaskDayRecord } from '../tasks/days';
import { img, seedAttempt } from './task-photos-helpers';

export const B = '2026-12-01';
const E = addDays(B, 61);
export const DAYS = dayRange(B, addDays(B, 20));
export const BLANK_NOTES = ['\n', '\u3000', '   '] as const;

export type ShownTask = {
  day: string; id: string; title: string; repeat: string; startDay: string; endDay: string | null;
  done: boolean; minutes: number | null; difficulty: string | null; note: string;
  photos: { name: string; url: string }[];
};
export type FuzzCtx = {
  w: World; r: (n: number) => number; seed: number; log: string[];
  counter: { k: number }; skippedRecs: Set<string>;
};

export const makeRng = (seed: number) => {
  const box = { s: seed >>> 0 };
  return (n: number): number => {
    box.s = (Math.imul(box.s, 1664525) + 1013904223) >>> 0;
    return Math.floor((box.s / 2 ** 32) * n);
  };
};

export const must = (cond: boolean, ctx: FuzzCtx, msg: string): void => {
  if (!cond) throw new Error(`seed=${ctx.seed}: ${msg}\n${ctx.log.slice(-16).join('\n')}`);
};

export const callRoute = async (ctx: FuzzCtx, method: string, url: string, payload?: object) => {
  const res = await ctx.w.app.inject({ method: method as never, url, payload });
  const entry = `${method} ${url} ${JSON.stringify(payload ?? '')} -> ${res.statusCode}`;
  ctx.log = [...ctx.log.slice(-20), entry];
  must(res.statusCode < 500, ctx, `500 body=${res.body.slice(0, 120)}`);
  return res;
};

export const viewTasks = async (w: World): Promise<ShownTask[]> => {
  const days = (await w.app.inject(`/api/tasks?from=${B}&to=${E}`)).json().days as { day: string; tasks: Omit<ShownTask, 'day'>[] }[];
  return days.flatMap((d) => d.tasks.map((t) => ({ day: d.day, ...t })));
};

export const dbAndDiskSnap = (w: World): string => {
  const dir = join(w.dataDir, 'photos');
  const files = existsSync(dir) ? readdirSync(dir).toSorted() : [];
  return JSON.stringify({
    s: w.db.prepare('SELECT * FROM task_series ORDER BY sort, id').all(),
    d: w.db.prepare('SELECT * FROM task_days ORDER BY series_id, day').all(),
    tp: w.db.prepare('SELECT * FROM task_photos ORDER BY series_id, day, file').all(),
    ap: w.db.prepare('SELECT * FROM attempt_photos ORDER BY attempt_id').all(),
    a: w.db.prepare('SELECT id FROM attempts ORDER BY id').all(),
    da: w.db.prepare('SELECT id FROM deleted_attempts ORDER BY id').all(),
    files,
  });
};

export const factsOf = (rows: readonly ShownTask[]): string[] =>
  rows
    .filter((t) => t.done || t.minutes !== null || t.difficulty !== null || t.note.trim() !== '' || t.photos.length > 0)
    .map((t) => `${t.note.trim()}|${t.done}|${t.minutes}|${t.difficulty}|${t.photos.map((p) => p.name.slice(0, 8)).join(',')}`)
    .toSorted();

export const earlierOf = (rows: readonly ShownTask[], d: string): string[] =>
  rows.filter((t) => t.day < d).map((t) => JSON.stringify({ ...t, endDay: 0, id: 0 }));

const recSig = (r: { day: string; done: number; minutes: number | null; difficulty: string | null; note: string }) =>
  `${r.day}|${r.done}|${r.minutes}|${r.difficulty}|${r.note}`;

const readSkippedRecords = (w: World): Set<string> => {
  const rows = w.db.prepare('SELECT series_id, day, done, minutes, difficulty, note, skipped FROM task_days WHERE skipped = 1').all() as {
    series_id: string; day: string; done: number; minutes: number | null; difficulty: string | null; note: string; skipped: number;
  }[];
  const recs = rows
    .filter((r) => hasRecord({ seriesId: r.series_id, day: r.day, done: r.done === 1, minutes: r.minutes, difficulty: r.difficulty as TaskDayRecord['difficulty'], note: r.note, skipped: true }))
    .map(recSig);
  return new Set(recs);
};

const activeQuestionFiles = (w: World): string[] =>
  (w.db.prepare(`SELECT DISTINCT p.file FROM attempt_photos p
    WHERE p.origin IN ('sheet', 'parent')
      AND NOT EXISTS (SELECT 1 FROM deleted_attempts d WHERE d.id = p.attempt_id)
    ORDER BY p.file`).all() as { file: string }[]).map((x) => x.file);

export const checkGlobalInvariants = async (ctx: FuzzCtx, now: readonly ShownTask[]): Promise<void> => {
  const taskFiles = (ctx.w.db.prepare('SELECT DISTINCT file FROM task_photos ORDER BY file').all() as { file: string }[]).map((x) => x.file);
  const qFiles = activeQuestionFiles(ctx.w);
  const expected = [...new Set([...taskFiles, ...qFiles])].toSorted();
  const dir = join(ctx.w.dataDir, 'photos');
  const disk = existsSync(dir) ? readdirSync(dir).toSorted() : [];
  must(JSON.stringify(expected) === JSON.stringify(disk), ctx, `disk mismatch exp=${expected.length} disk=${disk.length}`);
  must(now.every((x) => x.photos.length <= 6), ctx, 'more than 6 photos on a day');
  const shown = new Set(now.flatMap((x) => x.photos.map((p) => p.name)));
  const far = Number((ctx.w.db.prepare('SELECT COUNT(*) n FROM task_photos WHERE day > ?').get(E) as { n: number }).n);
  must(far > 0 || taskFiles.every((f) => shown.has(f)), ctx, 'stored task photo not visible anywhere');
  const curSkipped = readSkippedRecords(ctx.w);
  ctx.skippedRecs.forEach((sig) => must(curSkipped.has(sig), ctx, `deleted record disappeared: ${sig}`));
  ctx.skippedRecs = curSkipped;
  const shownSigs = new Set(now.map((t) => `${t.day}|${Number(t.done)}|${t.minutes}|${t.difficulty}|${t.note}`));
  curSkipped.forEach((sig) => must(!shownSigs.has(sig), ctx, `deleted record resurrected: ${sig}`));
};

export const checkQuestionPhotosServed = async (ctx: FuzzCtx): Promise<void> => {
  for (const file of activeQuestionFiles(ctx.w)) {
    const res = await ctx.w.app.inject(`/api/photos/${file}`);
    must(res.statusCode === 200, ctx, `active question photo ${file.slice(0, 8)} returned ${res.statusCode}`);
  }
};

export const seedQuestionPhoto = async (ctx: FuzzCtx, width: number, hidden: boolean): Promise<string> => {
  const id = `q-${ctx.counter.k++}`;
  const ws = 'aaaaaaaaaaaaaaaa';
  seedAttempt(ctx.w, id, ws, hidden ? 100 : 1000 + ctx.counter.k, `q-${id}`);
  const up = await ctx.w.app.inject({ method: 'PUT', url: `/api/attempts/${id}/photo`, payload: { image: img(width, 16), mime: 'image/jpeg' } });
  must(up.statusCode === 200, ctx, `seed attempt photo failed ${up.statusCode}`);
  if (hidden) seedAttempt(ctx.w, `q-${ctx.counter.k++}`, ws, 2000 + ctx.counter.k, `q-new-${ctx.counter.k}`);
  return String(up.json().photo.url).split('/').pop()!;
};

export const pickSkippedDay = (w: World, id: string, r: (n: number) => number): string | undefined => {
  const rows = w.db.prepare('SELECT day FROM task_days WHERE series_id = ? AND skipped = 1').all(id) as { day: string }[];
  return rows.length ? rows[r(rows.length)].day : undefined;
};
