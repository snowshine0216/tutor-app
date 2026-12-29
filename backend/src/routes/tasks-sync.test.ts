import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../server';
import { openDb, type Db } from '../store/db';
import { testConfig } from '../test-config';

type Ctx = { app: FastifyInstance; db: Db; logs: string[] };

const makeApp = async (): Promise<Ctx> => {
  const db = openDb(':memory:');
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

const create = (app: FastifyInstance, over: Record<string, unknown> = {}) =>
  app.inject({
    method: 'POST', url: '/api/tasks',
    payload: { title: '口算', subject: 'math', detail: '', repeat: 'daily', weekdays: [], startDay: '2026-12-01', ...over },
  });

const putDay = (app: FastifyInstance, id: string, day: string, payload: Record<string, unknown>) =>
  app.inject({ method: 'PUT', url: `/api/tasks/${id}/days/${day}`, payload });

const patchTask = (app: FastifyInstance, id: string, payload: Record<string, unknown>) =>
  app.inject({ method: 'PATCH', url: `/api/tasks/${id}`, payload });

const checkStaleAndLogs = async (ctx: Ctx) => {
  const t = (await create(ctx.app)).json() as { id: string };
  const writer = 'writer-secret-id-1';
  const baseNote = '秘密基准备注';
  expect((await putDay(ctx.app, t.id, '2026-12-02', { done: true, minutes: 25, difficulty: 'hard', note: '新备注', writer, seq: 5, baseNote: '' })).statusCode).toBe(200);
  const stale = await putDay(ctx.app, t.id, '2026-12-02', { done: false, minutes: 10, difficulty: 'easy', note: '旧备注', writer, seq: 4, baseNote });
  expect(stale.json()).toMatchObject({ done: true, minutes: 25, difficulty: 'hard', note: '新备注' });
  const other = await putDay(ctx.app, t.id, '2026-12-02', { done: false, minutes: 15, difficulty: 'easy', writer: 'writer-2', seq: 1 });
  expect(other.json()).toMatchObject({ done: false, minutes: 15, difficulty: 'easy', note: '新备注' });
  expect((await putDay(ctx.app, t.id, '2026-12-02', { done: true, writer, seq: 3 })).json()).toMatchObject({ done: false });
  const joined = ctx.logs.join(' ');
  expect(joined).not.toContain(writer);
  expect(joined).not.toContain(baseNote);
  expect(joined).not.toContain('旧备注');
};

const checkMergeAndTooLong = async (ctx: Ctx) => {
  const t = (await create(ctx.app)).json() as { id: string };
  const a1 = await putDay(ctx.app, t.id, '2026-12-02', { note: '我写的', writer: 'dev-a', seq: 1, baseNote: '' });
  expect(a1.json()).toMatchObject({ note: '我写的' });
  expect(a1.json().noteMerged).toBeFalsy();
  const b1 = await putDay(ctx.app, t.id, '2026-12-02', { note: '另一台', writer: 'dev-b', seq: 1, baseNote: '' });
  expect(b1.json()).toMatchObject({ note: '另一台\n\n我写的', noteMerged: true });
  expect((await putDay(ctx.app, t.id, '2026-12-02', { note: '我写的', writer: 'dev-a', seq: 1, baseNote: '' })).json().note).toBe('另一台\n\n我写的');
  const longA = '甲'.repeat(600);
  await putDay(ctx.app, t.id, '2026-12-03', { note: longA, writer: 'dev-a', seq: 1, baseNote: '' });
  const tooLong = await putDay(ctx.app, t.id, '2026-12-03', { note: '乙'.repeat(600), writer: 'dev-b', seq: 1, baseNote: '' });
  expect(tooLong.statusCode).toBe(409);
  expect(tooLong.json()).toEqual({ code: 'too_long', note: longA });
  expect((await putDay(ctx.app, t.id, '2026-12-03', { note: '短', writer: 'dev-b', seq: 1, baseNote: '' })).json()).toMatchObject({ note: `短\n\n${longA}`, noteMerged: true });
};

const checkCreateIdemp = async (ctx: Ctx, id: string, foreignId: string) => {
  const first = await create(ctx.app, { id, title: '幂等任务' });
  expect(first.statusCode).toBe(200);
  expect((await create(ctx.app, { id, title: '幂等任务' })).json()).toEqual(first.json());
  expect(ctx.db.prepare('SELECT COUNT(*) AS n FROM task_series').get()).toEqual({ n: 2 });
  expect((await create(ctx.app, { id, title: '想覆盖' })).statusCode).toBe(400);
  expect((await create(ctx.app, { id: 'not-a-uuid', title: '坏id' })).statusCode).toBe(400);
  expect((await create(ctx.app, { id: foreignId, title: '覆盖别的' })).statusCode).toBe(400);
};

const checkSplitPatchIdemp = async (ctx: Ctx, id: string, foreignId: string) => {
  const splitId = randomUUID();
  const p1 = await patchTask(ctx.app, id, { day: '2026-12-03', scope: 'day', title: '改一天', newId: splitId });
  expect(p1.json()).toEqual({ id: splitId });
  expect((await patchTask(ctx.app, id, { day: '2026-12-03', scope: 'day', title: '改一天', newId: splitId })).json()).toEqual({ id: splitId });
  expect((await patchTask(ctx.app, id, { day: '2026-12-03', scope: 'day', title: '不同', newId: splitId })).statusCode).toBe(400);
  expect((await patchTask(ctx.app, id, { day: '2026-12-04', scope: 'day', title: '坏', newId: 'bad' })).statusCode).toBe(400);
  expect((await patchTask(ctx.app, id, { day: '2026-12-04', scope: 'day', title: '撞了', newId: foreignId })).statusCode).toBe(400);
  expect((ctx.db.prepare('SELECT title FROM task_series WHERE id = ?').get(foreignId) as { title: string }).title).toBe('别的任务');
};

describe('T162 backend sync, idempotency and max day', () => {
  it('ignores stale fields from the same device, returns stored state, and never logs metadata', { meta: { guards: ['R397.1'] } }, async () => {
    const ctx = await makeApp();
    try { await checkStaleAndLogs(ctx); } finally { await ctx.app.close(); ctx.db.close(); }
    expect(ctx.logs.join(' ')).not.toContain('writer-secret-id-1');
  });
  it('merges competing notes with diary rule, rejects over-limit merge with 409, and avoids doubling own writes', { meta: { guards: ['R397.2'] } }, async () => {
    const ctx = await makeApp();
    let count: unknown;
    try { await checkMergeAndTooLong(ctx); count = ctx.db.prepare('SELECT COUNT(*) AS n FROM task_days').get(); }
    finally { await ctx.app.close(); ctx.db.close(); }
    expect(count).toEqual({ n: 2 });
  });
  it('makes POST and split PATCH idempotent by client UUID and rejects foreign or malformed ids', { meta: { guards: ['R397.3'] } }, () => withApp(async (ctx) => {
    const foreign = (await create(ctx.app, { title: '别的任务' })).json() as { id: string };
    const id = randomUUID();
    await checkCreateIdemp(ctx, id, foreign.id);
    await checkSplitPatchIdemp(ctx, id, foreign.id);
  }));
  it('refuses create and edit days after 2099-12-31 with 400', { meta: { guards: ['R397.4'] } }, () => withApp(async (ctx) => {
    expect((await create(ctx.app, { startDay: '2100-01-01' })).statusCode).toBe(400);
    expect((await create(ctx.app, { startDay: '9999-12-31', repeat: 'weekly', weekdays: [1] })).statusCode).toBe(400);
    expect((await create(ctx.app, { startDay: '2099-12-31', endDay: '2100-01-01' })).statusCode).toBe(400);
    const id = ((await create(ctx.app, { startDay: '2099-12-31', repeat: 'none' })).json() as { id: string }).id;
    expect((await patchTask(ctx.app, id, { day: '2099-12-31', scope: 'onward', startDay: '2100-01-01' })).statusCode).toBe(400);
    expect((await patchTask(ctx.app, id, { day: '2100-01-01', scope: 'onward', title: '超界' })).statusCode).toBe(400);
    expect((await patchTask(ctx.app, id, { day: '2099-12-31', scope: 'onward', repeat: 'daily', endDay: '2100-01-01' })).statusCode).toBe(400);
  }));
});
