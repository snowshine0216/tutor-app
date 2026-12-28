import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import { buildServer } from '../server';
import { migrate, openDb, type Db } from '../store/db';
import { testConfig } from '../test-config';

type Ctx = { app: FastifyInstance; db: Db; logs: string[] };

const makeApp = async (path = ':memory:'): Promise<Ctx> => {
  const db = openDb(path);
  const logs: string[] = [];
  const app = await buildServer({
    db, config: testConfig({}), pickBrain: () => ({ missing: 'X' }), brainFor: () => ({ missing: 'X' }),
  });
  app.log.warn = ((a: unknown, b?: unknown) => logs.push(JSON.stringify([a, b]))) as typeof app.log.warn;
  app.log.error = ((a: unknown, b?: unknown) => logs.push(JSON.stringify([a, b]))) as typeof app.log.error;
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

const createTask = async (app: FastifyInstance, payload: Record<string, unknown>) =>
  app.inject({ method: 'POST', url: '/api/tasks', payload });

const dailyPayload = (over: Record<string, unknown> = {}) => ({
  title: '每日口算', subject: 'math', detail: '20道', repeat: 'daily', weekdays: [], startDay: '2026-12-01', ...over,
});

const expectRefusedUnchanged = async (ctx: Ctx, status: number, code: string, req: { method: string; url: string; payload?: unknown }) => {
  const before = snapshot(ctx.db);
  const res = await ctx.app.inject(req as never);
  expect(res.statusCode).toBe(status);
  expect(res.json()).toEqual({ code });
  expect(snapshot(ctx.db)).toEqual(before);
};

describe('POST and GET /api/tasks', () => {
  it('creates tasks, lists empty and populated days ordered by sort then id', () => withApp(async (ctx) => {
    const a = (await createTask(ctx.app, dailyPayload({ title: 'A', repeat: 'none' }))).json();
    const b = (await createTask(ctx.app, dailyPayload({ title: 'B', repeat: 'weekly', weekdays: [1, 3], startDay: '2026-12-02', endDay: '2026-12-09' }))).json();
    expect(a.sort).toBeLessThan(b.sort);
    expect(b.weekdays).toEqual([1, 3]);
    const res = await ctx.app.inject('/api/tasks?from=2026-12-01&to=2026-12-03');
    expect(res.statusCode).toBe(200);
    expect(res.json().days.map((d: { day: string; tasks: { id: string }[] }) => [d.day, d.tasks.map((t) => t.id)]))
      .toEqual([['2026-12-01', [a.id]], ['2026-12-02', [b.id]], ['2026-12-03', []]]);
  }));

  it('refuses invalid POST payloads without modifying tables or leaking titles', () => withApp(async (ctx) => {
    const secret = '宝贝秘密作业标题';
    const cases = [
      dailyPayload({ title: '' }),
      dailyPayload({ title: secret, extra: 1 }),
      dailyPayload({ title: secret, repeat: 'weekly', weekdays: [] }),
      dailyPayload({ title: secret, repeat: 'daily', weekdays: [1] }),
      dailyPayload({ title: secret, repeat: 'none', endDay: '2026-12-05' }),
      dailyPayload({ title: secret, endDay: '2026-11-30' }),
      dailyPayload({ title: secret, startDay: '2026-02-30' }),
    ];
    for (const payload of cases) {
      await expectRefusedUnchanged(ctx, 400, 'bad_request', { method: 'POST', url: '/api/tasks', payload });
    }
    expect(ctx.logs.join(' ')).not.toContain(secret);
  }));

  it('refuses invalid GET ranges (>62 days, from>to, invalid day)', () => withApp(async (ctx) => {
    await expectRefusedUnchanged(ctx, 400, 'bad_request', { method: 'GET', url: '/api/tasks?from=2026-12-01&to=2027-02-01' });
    await expectRefusedUnchanged(ctx, 400, 'bad_request', { method: 'GET', url: '/api/tasks?from=2026-12-05&to=2026-12-04' });
    await expectRefusedUnchanged(ctx, 400, 'bad_request', { method: 'GET', url: '/api/tasks?from=2026-02-30&to=2026-03-01' });
    const ok62 = await ctx.app.inject('/api/tasks?from=2026-12-01&to=2027-01-31');
    expect(ok62.statusCode).toBe(200);
    expect(ok62.json().days).toHaveLength(62);
  }));
});

describe('PUT /api/tasks/:id/days/:day records', () => {
  it('saves and updates record fields independently and allows undo', () => withApp(async (ctx) => {
    const task = (await createTask(ctx.app, dailyPayload({ repeat: 'none' }))).json();
    const put = (payload: unknown) => ctx.app.inject({ method: 'PUT', url: `/api/tasks/${task.id}/days/2026-12-01`, payload: payload as never });
    expect((await put({ minutes: 15 })).json()).toMatchObject({ done: false, minutes: 15, difficulty: null, note: '' });
    expect((await put({ done: true, difficulty: 'easy', note: '很棒' })).json()).toMatchObject({ done: true, minutes: 15, difficulty: 'easy', note: '很棒' });
    expect((await put({ done: false, minutes: null })).json()).toMatchObject({ done: false, minutes: null, difficulty: 'easy', note: '很棒' });
  }));

  it('refuses empty body, bad input, unknown id and non-member day without leaks', () => withApp(async (ctx) => {
    const task = (await createTask(ctx.app, dailyPayload({ repeat: 'none' }))).json();
    const secret = '悄悄话备注';
    await expectRefusedUnchanged(ctx, 400, 'bad_request', { method: 'PUT', url: `/api/tasks/${task.id}/days/2026-12-01`, payload: {} });
    await expectRefusedUnchanged(ctx, 400, 'bad_request', { method: 'PUT', url: `/api/tasks/${task.id}/days/2026-12-01`, payload: { minutes: 601, note: secret } });
    await expectRefusedUnchanged(ctx, 400, 'bad_request', { method: 'PUT', url: `/api/tasks/${task.id}/days/2026-02-30`, payload: { done: true } });
    await expectRefusedUnchanged(ctx, 404, 'not_found', { method: 'PUT', url: '/api/tasks/missing/days/2026-12-01', payload: { done: true } });
    await expectRefusedUnchanged(ctx, 409, 'not_on_day', { method: 'PUT', url: `/api/tasks/${task.id}/days/2026-12-02`, payload: { done: true } });
    expect(ctx.logs.join(' ')).not.toContain(secret);
  }));
});

describe('PATCH and DELETE /api/tasks/:id', () => {
  it('edits one day of a repeating task without touching other days and inherits sort', () => withApp(async (ctx) => {
    const first = (await createTask(ctx.app, dailyPayload({ title: 'A' }))).json();
    const second = (await createTask(ctx.app, dailyPayload({ title: 'B' }))).json();
    await ctx.app.inject({ method: 'PUT', url: `/api/tasks/${first.id}/days/2026-12-02`, payload: { done: true, minutes: 10 } });
    await ctx.app.inject({ method: 'PUT', url: `/api/tasks/${first.id}/days/2026-12-03`, payload: { done: true, minutes: 20 } });
    const res = await ctx.app.inject({ method: 'PATCH', url: `/api/tasks/${first.id}`, payload: { day: '2026-12-02', scope: 'day', title: 'A-改' } });
    expect(res.statusCode).toBe(200);
    const days = (await ctx.app.inject('/api/tasks?from=2026-12-01&to=2026-12-03')).json().days;
    expect(days[0].tasks.map((t: { title: string }) => t.title)).toEqual(['A', 'B']);
    expect(days[1].tasks).toMatchObject([{ id: res.json().id, title: 'A-改', done: true, minutes: 10 }, { id: second.id, title: 'B' }]);
    expect(days[2].tasks[0]).toMatchObject({ id: first.id, title: 'A', done: true, minutes: 20 });
  }));

  it('splits onward keeping earlier records untouched and moving lines >= d', () => withApp(async (ctx) => {
    const s = (await createTask(ctx.app, dailyPayload({ title: '原', endDay: '2026-12-10' }))).json();
    await ctx.app.inject({ method: 'PUT', url: `/api/tasks/${s.id}/days/2026-12-02`, payload: { done: true, note: 'before' } });
    await ctx.app.inject({ method: 'PUT', url: `/api/tasks/${s.id}/days/2026-12-05`, payload: { minutes: 12, note: 'after' } });
    await ctx.app.inject({ method: 'POST', url: `/api/tasks/${s.id}/delete`, payload: { day: '2026-12-06', scope: 'day' } });
    const res = await ctx.app.inject({ method: 'PATCH', url: `/api/tasks/${s.id}`, payload: { day: '2026-12-04', scope: 'onward', title: '新' } });
    expect(res.statusCode).toBe(200);
    const newId = res.json().id;
    expect(newId).not.toBe(s.id);
    const days = (await ctx.app.inject('/api/tasks?from=2026-12-02&to=2026-12-06')).json().days;
    expect(days[0].tasks[0]).toMatchObject({ id: s.id, title: '原', done: true, note: 'before', endDay: '2026-12-03' });
    expect(days[3].tasks[0]).toMatchObject({ id: newId, title: '新', minutes: 12, note: 'after', endDay: '2026-12-10' });
    expect(days[4].tasks).toEqual([]);
  }));

  it('moves a one-off and its record even when target had a stale line', () => withApp(async (ctx) => {
    const s = (await createTask(ctx.app, dailyPayload({ repeat: 'none', startDay: '2026-12-02' }))).json();
    await ctx.app.inject({ method: 'PUT', url: `/api/tasks/${s.id}/days/2026-12-02`, payload: { done: true, minutes: 8 } });
    ctx.db.prepare('INSERT INTO task_days(series_id, day, skipped) VALUES(?,?,1)').run(s.id, '2026-12-05');
    const res = await ctx.app.inject({ method: 'PATCH', url: `/api/tasks/${s.id}`, payload: { day: '2026-12-02', scope: 'onward', startDay: '2026-12-05' } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ id: s.id });
    const days = (await ctx.app.inject('/api/tasks?from=2026-12-02&to=2026-12-05')).json().days;
    expect(days[0].tasks).toEqual([]);
    expect(days[3].tasks[0]).toMatchObject({ id: s.id, done: true, minutes: 8 });
  }));

  it('refuses schedule changes with scope day and invalid merged rules', () => withApp(async (ctx) => {
    const s = (await createTask(ctx.app, dailyPayload())).json();
    await expectRefusedUnchanged(ctx, 400, 'bad_request', { method: 'PATCH', url: `/api/tasks/${s.id}`, payload: { day: '2026-12-02', scope: 'day', repeat: 'weekdays' } });
    await expectRefusedUnchanged(ctx, 400, 'bad_request', { method: 'PATCH', url: `/api/tasks/${s.id}`, payload: { day: '2026-12-02', scope: 'day', startDay: '2026-12-02' } });
    await expectRefusedUnchanged(ctx, 400, 'bad_request', { method: 'PATCH', url: `/api/tasks/${s.id}`, payload: { day: '2026-12-02', scope: 'onward', repeat: 'weekly', weekdays: [] } });
    await expectRefusedUnchanged(ctx, 409, 'not_on_day', { method: 'PATCH', url: `/api/tasks/${s.id}`, payload: { day: '2026-11-30', scope: 'day', title: 'x' } });
    await expectRefusedUnchanged(ctx, 404, 'not_found', { method: 'PATCH', url: '/api/tasks/missing', payload: { day: '2026-12-01', scope: 'day', title: 'x' } });
  }));

  it('keeps both records when editing another day of a one-off turned from daily', { meta: { guards: ['R380.1'] } }, () => withApp(async (ctx) => {
    const s = (await createTask(ctx.app, dailyPayload({ title: 'A', startDay: '2026-12-01' }))).json();
    await ctx.app.inject({ method: 'PUT', url: `/api/tasks/${s.id}/days/2026-12-01`, payload: { done: true, note: 'r1' } });
    await ctx.app.inject({ method: 'PUT', url: `/api/tasks/${s.id}/days/2026-12-05`, payload: { done: true, note: 'r5' } });
    expect((await ctx.app.inject({ method: 'PATCH', url: `/api/tasks/${s.id}`, payload: { day: '2026-12-01', scope: 'onward', repeat: 'none' } })).statusCode).toBe(200);
    const edit = await ctx.app.inject({ method: 'PATCH', url: `/api/tasks/${s.id}`, payload: { day: '2026-12-05', scope: 'day', title: 'B' } });
    expect(edit.statusCode).toBe(200);
    expect(edit.json().id).not.toBe(s.id);
    const days = (await ctx.app.inject('/api/tasks?from=2026-12-01&to=2026-12-05')).json().days;
    expect(days[0].tasks).toMatchObject([{ id: s.id, title: 'A', done: true, note: 'r1' }]);
    expect(days[4].tasks).toMatchObject([{ id: edit.json().id, title: 'B', done: true, note: 'r5' }]);
  }));

  it('keeps target record when moving a one-off onto a skipped line with a record', () => withApp(async (ctx) => {
    const s = (await createTask(ctx.app, dailyPayload({ repeat: 'none', startDay: '2026-12-02' }))).json();
    await ctx.app.inject({ method: 'PUT', url: `/api/tasks/${s.id}/days/2026-12-02`, payload: { done: true, note: 'moving' } });
    ctx.db.prepare("INSERT INTO task_days(series_id, day, done, note, skipped) VALUES(?,?,1,'kept-skipped',1)").run(s.id, '2026-12-05');
    const res = await ctx.app.inject({ method: 'PATCH', url: `/api/tasks/${s.id}`, payload: { day: '2026-12-02', scope: 'onward', startDay: '2026-12-05' } });
    expect(res.statusCode).toBe(200);
    expect(res.json().id).not.toBe(s.id);
    expect(ctx.db.prepare('SELECT note, skipped FROM task_days WHERE series_id=? AND day=?').get(s.id, '2026-12-05'))
      .toEqual({ note: 'kept-skipped', skipped: 1 });
    const days = (await ctx.app.inject('/api/tasks?from=2026-12-02&to=2026-12-05')).json().days;
    expect(days[0].tasks).toEqual([]);
    expect(days[3].tasks).toMatchObject([{ id: res.json().id, done: true, note: 'moving' }]);
  }));

  it('splits onward when an earlier line exists even if day <= startDay', { meta: { guards: ['R380.2'] } }, () => withApp(async (ctx) => {
    const s = (await createTask(ctx.app, dailyPayload({ title: 'A', startDay: '2026-12-01' }))).json();
    await ctx.app.inject({ method: 'PUT', url: `/api/tasks/${s.id}/days/2026-12-02`, payload: { done: true, note: 'r2' } });
    await ctx.app.inject({ method: 'PUT', url: `/api/tasks/${s.id}/days/2026-12-05`, payload: { done: true, note: 'r5' } });
    expect((await ctx.app.inject({ method: 'PATCH', url: `/api/tasks/${s.id}`, payload: { day: '2026-12-01', scope: 'onward', startDay: '2026-12-28' } })).statusCode).toBe(200);
    const edit = await ctx.app.inject({ method: 'PATCH', url: `/api/tasks/${s.id}`, payload: { day: '2026-12-05', scope: 'onward', title: 'B' } });
    expect(edit.statusCode).toBe(200);
    expect(edit.json().id).not.toBe(s.id);
    const days = (await ctx.app.inject('/api/tasks?from=2026-12-02&to=2026-12-28')).json().days;
    expect(days[0].tasks).toMatchObject([{ id: s.id, title: 'A', done: true, note: 'r2' }]);
    expect(days[3].tasks).toMatchObject([{ id: edit.json().id, title: 'B', done: true, note: 'r5' }]);
    expect(days[4].tasks).toEqual([]);
    expect(days[26].tasks).toMatchObject([{ id: edit.json().id, title: 'B' }]);
  }));

  it('stores whitespace-only note as typed without making the day a record', () => withApp(async (ctx) => {
    const s = (await createTask(ctx.app, dailyPayload({ startDay: '2026-12-01' }))).json();
    const put = await ctx.app.inject({ method: 'PUT', url: `/api/tasks/${s.id}/days/2026-12-03`, payload: { note: '   ' } });
    expect(put.statusCode).toBe(200);
    expect(put.json().note).toBe('   ');
    await ctx.app.inject({ method: 'PATCH', url: `/api/tasks/${s.id}`, payload: { day: '2026-12-01', scope: 'onward', startDay: '2026-12-10' } });
    const days = (await ctx.app.inject('/api/tasks?from=2026-12-03&to=2026-12-03')).json().days;
    expect(days[0].tasks).toEqual([]);
  }));

  it('soft-deletes day and onward without deleting rows', () => withApp(async (ctx) => {
    const s = (await createTask(ctx.app, dailyPayload())).json();
    await ctx.app.inject({ method: 'PUT', url: `/api/tasks/${s.id}/days/2026-12-03`, payload: { done: true } });
    await ctx.app.inject({ method: 'PUT', url: `/api/tasks/${s.id}/days/2026-12-05`, payload: { done: true } });
    expect((await ctx.app.inject({ method: 'POST', url: `/api/tasks/${s.id}/delete`, payload: { day: '2026-12-03', scope: 'day' } })).json()).toEqual({ deleted: true });
    expect((await ctx.app.inject({ method: 'POST', url: `/api/tasks/${s.id}/delete`, payload: { day: '2026-12-04', scope: 'onward' } })).json()).toEqual({ deleted: true });
    expect(ctx.db.prepare('SELECT COUNT(*) AS n FROM task_days').get()).toEqual({ n: 2 });
    const days = (await ctx.app.inject('/api/tasks?from=2026-12-02&to=2026-12-05')).json().days;
    expect(days.map((d: { tasks: unknown[] }) => d.tasks.length)).toEqual([1, 0, 0, 0]);
  }));
});

describe('transactions, persistence and rollback safety', () => {
  it('rolls back entire onward split when a DB failure occurs mid-transaction', () => withApp(async (ctx) => {
    const s = (await createTask(ctx.app, dailyPayload())).json();
    await ctx.app.inject({ method: 'PUT', url: `/api/tasks/${s.id}/days/2026-12-05`, payload: { done: true } });
    const before = snapshot(ctx.db);
    ctx.db.exec("CREATE TRIGGER fail_split BEFORE UPDATE OF series_id ON task_days BEGIN SELECT RAISE(ABORT, 'boom'); END");
    const res = await ctx.app.inject({ method: 'PATCH', url: `/api/tasks/${s.id}`, payload: { day: '2026-12-04', scope: 'onward', title: '新' } });
    expect(res.statusCode).toBe(500);
    expect(snapshot(ctx.db)).toEqual(before);
  }));

  it('persists across close/reopen and survives schema_version rollback to 15', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-t161-'));
    const file = join(dir, 'tasks.db');
    try {
      const ctx1 = await makeApp(file);
      const s = (await createTask(ctx1.app, dailyPayload({ repeat: 'none' }))).json();
      await ctx1.app.inject({ method: 'PUT', url: `/api/tasks/${s.id}/days/2026-12-01`, payload: { done: true, minutes: 25, difficulty: 'hard', note: '复习' } });
      await ctx1.app.close();
      ctx1.db.close();
      const ctx2 = await makeApp(file);
      ctx2.db.exec('UPDATE schema_version SET version = 15');
      migrate(ctx2.db);
      const days = (await ctx2.app.inject('/api/tasks?from=2026-12-01&to=2026-12-01')).json().days;
      expect(days[0].tasks[0]).toMatchObject({ id: s.id, done: true, minutes: 25, difficulty: 'hard', note: '复习' });
      await ctx2.app.close();
      ctx2.db.close();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
