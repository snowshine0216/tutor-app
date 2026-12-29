import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildServer } from '../server';
import { migrate, openDb, type Db } from '../store/db';
import { testConfig } from '../test-config';

type Ctx = { app: Awaited<ReturnType<typeof buildServer>>; db: Db; logs: string[] };

const makeApp = async (path = ':memory:'): Promise<Ctx> => {
  const db = openDb(path);
  const logs: string[] = [];
  const app = await buildServer({
    db, config: testConfig({}), pickBrain: () => ({ missing: 'X' }), brainFor: () => ({ missing: 'X' }),
  });
  app.log.warn = ((a: unknown, b?: unknown) => logs.push(JSON.stringify([a, b]))) as typeof app.log.warn;
  return { app, db, logs };
};

const withApp = async (fn: (ctx: Ctx) => Promise<void>) => {
  const ctx = await makeApp();
  try { await fn(ctx); } finally { await ctx.app.close(); ctx.db.close(); }
};

const snapshot = (db: Db) => ({
  series: db.prepare('SELECT * FROM task_series ORDER BY sort, id').all(),
  days: db.prepare('SELECT * FROM task_days ORDER BY series_id, day').all(),
});

const createTask = (app: Ctx['app'], over: Record<string, unknown> = {}) =>
  app.inject({
    method: 'POST', url: '/api/tasks',
    payload: { title: 'A', subject: 'math', detail: '20道', repeat: 'daily', weekdays: [], startDay: '2026-12-01', ...over },
  });

const expectRefused = async (ctx: Ctx, status: number, code: string, req: Record<string, unknown>) => {
  const before = snapshot(ctx.db);
  const res = await ctx.app.inject(req as never);
  expect(res.statusCode).toBe(status);
  expect(res.json()).toEqual({ code });
  expect(snapshot(ctx.db)).toEqual(before);
};

describe('PUT /api/tasks/:id/days/:day records', () => {
  it('saves and updates record fields independently and allows undo', () => withApp(async (ctx) => {
    const task = (await createTask(ctx.app, { repeat: 'none' })).json();
    const put = (payload: unknown) => ctx.app.inject({ method: 'PUT', url: `/api/tasks/${task.id}/days/2026-12-01`, payload: payload as never });
    expect((await put({ minutes: 15 })).json()).toMatchObject({ done: false, minutes: 15, difficulty: null, note: '' });
    expect((await put({ done: true, difficulty: 'easy', note: '很棒' })).json()).toMatchObject({ done: true, minutes: 15, difficulty: 'easy', note: '很棒' });
    expect((await put({ done: false, minutes: null })).json()).toMatchObject({ done: false, minutes: null, difficulty: 'easy', note: '很棒' });
  }));

  it('refuses empty body, bad input, unknown id and non-member day without leaks', () => withApp(async (ctx) => {
    const task = (await createTask(ctx.app, { repeat: 'none' })).json();
    await expectRefused(ctx, 400, 'bad_request', { method: 'PUT', url: `/api/tasks/${task.id}/days/2026-12-01`, payload: {} });
    await expectRefused(ctx, 400, 'bad_request', { method: 'PUT', url: `/api/tasks/${task.id}/days/2026-12-01`, payload: { minutes: 601, note: '悄悄话备注' } });
    await expectRefused(ctx, 400, 'bad_request', { method: 'PUT', url: `/api/tasks/${task.id}/days/2026-02-30`, payload: { done: true } });
    await expectRefused(ctx, 404, 'not_found', { method: 'PUT', url: '/api/tasks/missing/days/2026-12-01', payload: { done: true } });
    await expectRefused(ctx, 409, 'not_on_day', { method: 'PUT', url: `/api/tasks/${task.id}/days/2026-12-02`, payload: { done: true } });
    expect(ctx.logs.join(' ')).not.toContain('悄悄话备注');
  }));
});

describe('T161 slice 2 regressions, transactions and rollback', () => {
  it('keeps target record when moving a one-off onto a skipped line with a record', () => withApp(async (ctx) => {
    const s = (await createTask(ctx.app, { repeat: 'none', startDay: '2026-12-02' })).json();
    await ctx.app.inject({ method: 'PUT', url: `/api/tasks/${s.id}/days/2026-12-02`, payload: { done: true, note: 'moving' } });
    ctx.db.prepare("INSERT INTO task_days(series_id, day, done, note, skipped) VALUES(?,?,1,'kept-skipped',1)").run(s.id, '2026-12-05');
    const res = await ctx.app.inject({ method: 'PATCH', url: `/api/tasks/${s.id}`, payload: { day: '2026-12-02', scope: 'onward', startDay: '2026-12-05' } });
    expect(res.json().id).not.toBe(s.id);
    expect(ctx.db.prepare('SELECT note, skipped FROM task_days WHERE series_id=? AND day=?').get(s.id, '2026-12-05')).toEqual({ note: 'kept-skipped', skipped: 1 });
    const days = (await ctx.app.inject('/api/tasks?from=2026-12-02&to=2026-12-05')).json().days;
    expect(days[0].tasks).toEqual([]);
    expect(days[3].tasks).toMatchObject([{ id: res.json().id, done: true, note: 'moving' }]);
  }));

  it('stores whitespace-only note as typed without making the day a record', () => withApp(async (ctx) => {
    const s = (await createTask(ctx.app)).json();
    expect((await ctx.app.inject({ method: 'PUT', url: `/api/tasks/${s.id}/days/2026-12-03`, payload: { note: '   ' } })).json().note).toBe('   ');
    await ctx.app.inject({ method: 'PATCH', url: `/api/tasks/${s.id}`, payload: { day: '2026-12-01', scope: 'onward', startDay: '2026-12-10' } });
    expect((await ctx.app.inject('/api/tasks?from=2026-12-03&to=2026-12-03')).json().days[0].tasks).toEqual([]);
  }));

  it('rolls back entire onward split when a DB failure occurs mid-transaction', () => withApp(async (ctx) => {
    const s = (await createTask(ctx.app)).json();
    await ctx.app.inject({ method: 'PUT', url: `/api/tasks/${s.id}/days/2026-12-05`, payload: { done: true } });
    const before = snapshot(ctx.db);
    ctx.db.exec("CREATE TRIGGER fail_split BEFORE UPDATE OF series_id ON task_days BEGIN SELECT RAISE(ABORT, 'boom'); END");
    expect((await ctx.app.inject({ method: 'PATCH', url: `/api/tasks/${s.id}`, payload: { day: '2026-12-04', scope: 'onward', title: '新' } })).statusCode).toBe(500);
    expect(snapshot(ctx.db)).toEqual(before);
  }));

  it('persists across close/reopen and survives schema_version rollback to 15', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-t161-'));
    const file = join(dir, 'tasks.db');
    try {
      const ctx1 = await makeApp(file);
      const s = (await createTask(ctx1.app, { repeat: 'none' })).json();
      await ctx1.app.inject({ method: 'PUT', url: `/api/tasks/${s.id}/days/2026-12-01`, payload: { done: true, minutes: 25, difficulty: 'hard', note: '复习' } });
      await ctx1.app.close(); ctx1.db.close();
      const ctx2 = await makeApp(file);
      ctx2.db.exec('UPDATE schema_version SET version = 15');
      migrate(ctx2.db);
      expect((await ctx2.app.inject('/api/tasks?from=2026-12-01&to=2026-12-01')).json().days[0].tasks[0])
        .toMatchObject({ id: s.id, done: true, minutes: 25, difficulty: 'hard', note: '复习' });
      await ctx2.app.close(); ctx2.db.close();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

it('accepts another write to an emptied off-schedule record but refuses skipped and unrecorded days',
  { meta: { guards: ['R387.2'] } }, () => withApp(async (ctx) => {
    const day = '2026-12-05';
    const { id } = (await createTask(ctx.app)).json<{ id: string }>();
    const done = (taskId: string, payload: { done?: boolean; note?: string }) =>
      ctx.app.inject({ method: 'PUT', url: `/api/tasks/${taskId}/days/${day}`, payload });
    expect((await done(id, { done: true })).statusCode).toBe(200);
    const revised = await ctx.app.inject({ method: 'PATCH', url: `/api/tasks/${id}`, payload: { day, scope: 'onward', repeat: 'weekdays' } });
    expect(revised.statusCode).toBe(200);
    const current = revised.json<{ id: string }>().id;
    expect((await done(current, { done: false })).statusCode).toBe(200);
    expect((await ctx.app.inject(`/api/tasks?from=${day}&to=${day}`)).json().days[0].tasks).toEqual([]);
    expect((await done(current, { done: true })).statusCode).toBe(200);
    expect((await done(current, { note: '周六补写' })).json()).toMatchObject({ done: true, note: '周六补写' });
    const deleted = await ctx.app.inject({ method: 'POST', url: `/api/tasks/${current}/delete`, payload: { day, scope: 'day' } });
    expect(deleted.statusCode).toBe(200);
    await expectRefused(ctx, 409, 'not_on_day', { method: 'PUT', url: `/api/tasks/${current}/days/${day}`, payload: { done: true } });
    await expectRefused(ctx, 409, 'not_on_day', { method: 'PUT', url: `/api/tasks/${current}/days/2026-12-06`, payload: { done: true } });
  }));

const checkNoDaysCases = async (ctx: Ctx) => {
  const { id } = (await createTask(ctx.app, { title: '阅读', startDay: '2028-04-10', endDay: '2028-04-16' })).json<{ id: string }>();
  expect((await ctx.app.inject({ method: 'POST', url: `/api/tasks/${id}/delete`, payload: { day: '2028-04-13', scope: 'day' } })).statusCode).toBe(200);
  const patchBody = (day: string, endDay: string | null) => ({ day, scope: 'onward', repeat: 'weekly', weekdays: [4], endDay });
  await expectRefused(ctx, 400, 'no_days', { method: 'PATCH', url: `/api/tasks/${id}`, payload: patchBody('2028-04-12', '2028-04-16') });
  await expectRefused(ctx, 400, 'no_days', { method: 'PATCH', url: `/api/tasks/${id}`, payload: patchBody('2028-04-10', '2028-04-16') });
  await expectRefused(ctx, 400, 'no_days', { method: 'POST', url: '/api/tasks', payload: { title: '无日', subject: 'math', repeat: 'weekly', weekdays: [4], startDay: '2028-04-10', endDay: '2028-04-12' } });
  return (await ctx.app.inject({ method: 'PATCH', url: `/api/tasks/${id}`, payload: patchBody('2028-04-12', null) })).statusCode;
};

it('refuses edits and new tasks that leave no visible day with 400 no_days without writing',
  { meta: { guards: ['R387.19'] } }, async () => {
    const status = { code: 0 };
    await withApp(async (ctx) => { status.code = await checkNoDaysCases(ctx); });
    expect(status.code).toBe(200);
  });
