import { rm } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { buildServer } from '../../backend/src/server';
import { openDb, type Db } from '../../backend/src/store/db';
import { testConfig } from '../../backend/src/test-config';
import { addDays } from '../../web/src/today/days';
import { buildDelete, buildRequest, formFor, type FormDraft, type FormRequest } from '../../web/src/today/form';
import type { Task } from '../../web/src/today/api';

type Server = Awaited<ReturnType<typeof buildServer>>;
const first = '2026-01-05';
const repeats = ['none', 'daily', 'weekdays', 'weekly'] as const;
const subjects = ['chinese', 'math', 'english', 'other'] as const;
const pick = (seed: number) => {
  const state = { n: seed };
  return (max: number) => {
    state.n = (Math.imul(state.n, 1664525) + 1013904223) >>> 0;
    return Math.floor(state.n / 4294967296 * max);
  };
};

const send = async (app: Server, request: FormRequest, seed: number) => {
  const result = await app.inject(request);
  expect(result.statusCode, `seed ${seed} ${request.method} ${result.body}`).toBe(200);
  return result;
};

const draftFor = (seed: number, day: string, base?: Task): FormDraft => {
  const random = pick(seed);
  return {
    ...formFor(day, base), title: ` 随机任务 ${seed} `, detail: `说明 ${random(100)}`,
    subject: subjects[random(4)]!, repeat: repeats[random(4)]!, weekdays: [1, 3, 3 + random(5)],
    endDay: random(3) ? addDays(day, 10 + random(10)) : '', scope: random(2) ? 'onward' : 'day',
  };
};

const assertVisible = async (app: Server, id: string, start: string, end: string, seed: number) => {
  const result = await app.inject({ url: `/api/tasks?from=${start}&to=${end}` });
  expect(result.statusCode).toBe(200);
  const { days } = result.json<{ days: { tasks: Task[] }[] }>();
  expect(days.some(({ tasks }) => tasks.some((task) => task.id === id)), `seed ${seed} added task not visible`).toBe(true);
};

const weekdaysAppear = (start: string, length: number) =>
  Array.from({ length }, (_, i) => new Date(addDays(start, i) + 'T00:00:00Z').getUTCDay())
    .some((day) => day >= 1 && day <= 5);

const shortWindow = async (app: Server, start: string, seed: number) => {
  const startDay = addDays(start, 12 + (seed % 7));
  const endDay = addDays(startDay, seed % 4);
  const draft = { ...draftFor(seed, startDay), startDay, endDay, repeat: 'weekdays' as const };
  const add = buildRequest(draft, startDay);
  if (add.request) {
    const created = await send(app, add.request, seed);
    await assertVisible(app, created.json<Task>().id, startDay, endDay, seed);
  }
  const canAppear = weekdaysAppear(startDay, seed % 4 + 1);
  expect(Boolean(add.request), `seed ${seed} bounded weekdays add`).toBe(canAppear);
  const existing = await send(app, buildRequest({ ...draft, repeat: 'daily' }, startDay).request!, seed);
  const task = existing.json<Task>();
  await assertVisible(app, task.id, startDay, endDay, seed);
  const edit = buildRequest({ ...draft, scope: 'onward' }, startDay, task);
  expect(Boolean(edit.request), `seed ${seed} bounded weekdays edit`).toBe(canAppear);
  if (edit.request) await send(app, edit.request, seed);
};

const seedTask = async (app: Server, start: string, repeat: Task['repeat'], seed: number) => {
  const draft = { ...draftFor(seed, start), repeat };
  const built = buildRequest(draft, start);
  expect(built.request, `seed ${seed} add`).toBeDefined();
  const created = await send(app, built.request!, seed);
  const task = created.json<Task>();
  await assertVisible(app, task.id, start, task.endDay ?? addDays(start, 6), seed);
  const recorded = await app.inject({
    method: 'PUT', url: `/api/tasks/${task.id}/days/${start}`, payload: { done: true, note: '最早的记录' },
  });
  expect(recorded.statusCode, `seed ${seed} record`).toBe(200);
  return task;
};

const earlier = (db: Db, selected: string) => db.prepare(
  'SELECT * FROM task_days WHERE day < ? ORDER BY day, series_id',
).all(selected);

const exercise = async (app: Server, db: Db, seed: number) => {
  const start = addDays(first, (seed - 162_000) * 28);
  await shortWindow(app, start, seed);
  const repeat = repeats[(seed - 162_000) % 4]!;
  const selected = repeat === 'none' ? start : addDays(start, 2);
  const task = await seedTask(app, start, repeat, seed);
  const prior = earlier(db, selected);
  const built = buildRequest(draftFor(seed + 994, selected, task), selected, task);
  expect(built.request, `seed ${seed} edit`).toBeDefined();
  const edited = await send(app, built.request!, seed);
  expect(earlier(db, selected), `seed ${seed} edit earlier records`).toEqual(prior);
  if (seed % 3 !== 0) return;
  const current = await app.inject({ url: `/api/tasks?from=${selected}&to=${selected}` });
  const updated = current.json<{ days: { tasks: Task[] }[] }>().days[0]?.tasks.find(({ id }) => id === edited.json<{ id: string }>().id);
  if (updated) await send(app, buildDelete(updated, selected, seed % 2 ? 'day' : 'onward'), seed);
  expect(earlier(db, selected), `seed ${seed} delete earlier records`).toEqual(prior);
};

it('accepts 200 seeded parent forms at the real task routes and preserves earlier records', async () => {
  const config = testConfig({});
  const db = openDb(':memory:');
  const app = await buildServer({ db, config, pickBrain: () => ({ missing: 'test' }), brainFor: () => ({ missing: 'test' }) });
  try {
    for (const seed of Array.from({ length: 200 }, (_, i) => 162_000 + i)) await exercise(app, db, seed);
  } finally {
    await app.close();
    db.close();
    await rm(config.dataDir, { recursive: true, force: true });
  }
});
