import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import { buildServer } from '../server';
import { openDb, type Db } from '../store/db';
import { testConfig } from '../test-config';

type Ctx = { app: FastifyInstance; db: Db; logs: string[] };

const withApp = async (fn: (ctx: Ctx) => Promise<void>) => {
  const db = openDb(':memory:');
  const logs: string[] = [];
  const app = await buildServer({ db, config: testConfig({}), pickBrain: () => ({ missing: 'X' }), brainFor: () => ({ missing: 'X' }) });
  app.log.warn = ((a: unknown, b?: unknown) => logs.push(JSON.stringify([a, b]))) as typeof app.log.warn;
  app.log.error = ((a: unknown, b?: unknown) => logs.push(JSON.stringify([a, b]))) as typeof app.log.error;
  try { await fn({ app, db, logs }); } finally { await app.close(); db.close(); }
};

const postTask = (app: FastifyInstance, over: Record<string, unknown> = {}) =>
  app.inject({ method: 'POST', url: '/api/tasks', payload: { title: '口算', subject: 'math', repeat: 'daily', weekdays: [], startDay: '2026-12-01', ...over } });

const postSec = (app: FastifyInstance, payload: Record<string, unknown>) =>
  app.inject({ method: 'POST', url: '/api/task-sections', payload });

const putOrder = (app: FastifyInstance, payload: Record<string, unknown>) =>
  app.inject({ method: 'PUT', url: '/api/tasks/order', payload });

const getDay = async (app: FastifyInstance, day = '2026-12-01') =>
  (await app.inject(`/api/tasks?from=${day}&to=${day}`)).json() as { days: { day: string; tasks: Record<string, unknown>[] }[]; sections: { id: string; name: string; sort: number }[] };

describe('/api/task-sections CRUD and validation', () => {
  it('creates, lists, renames, deletes sections and preserves task records', () => withApp(async ({ app }) => {
    const id = randomUUID();
    const c = await postSec(app, { id, name: '  晨读  ' });
    expect(c.statusCode).toBe(200);
    expect(c.json()).toEqual({ id, name: '晨读', sort: 1 });
    expect((await postSec(app, { id, name: '晨读' })).json()).toEqual({ id, name: '晨读', sort: 1 });
    expect((await app.inject('/api/task-sections')).json()).toEqual({ sections: [{ id, name: '晨读', sort: 1 }] });
    const t = (await postTask(app, { title: '朗读', sectionId: id })).json() as { id: string };
    await app.inject({ method: 'PUT', url: `/api/tasks/${t.id}/days/2026-12-01`, payload: { done: true, note: 'ok' } });
    expect((await app.inject({ method: 'PATCH', url: `/api/task-sections/${id}`, payload: { name: '早读' } })).json()).toEqual({ id, name: '早读', sort: 1 });
    expect((await app.inject({ method: 'DELETE', url: `/api/task-sections/${id}` })).json()).toEqual({ deleted: true });
    const snap = await getDay(app);
    expect(snap.sections).toEqual([]);
    expect(snap.days[0].tasks[0]).toMatchObject({ id: t.id, done: true, note: 'ok', sectionId: null, manualOrder: null });
  }));

  it('rejects reserved, >30 char, empty, invalid UUID, duplicate, and extra-field payloads without logging names', () => withApp(async ({ app, logs }) => {
    const secret = '私密分区名称';
    const badPosts = [{ name: '' }, { name: '   ' }, { name: 'a'.repeat(31) }, { name: '待完成' }, { name: '已完成' }, { id: 'not-uuid', name: secret }, { name: secret, extra: 1 }];
    for (const p of badPosts) expect((await postSec(app, p)).statusCode, JSON.stringify(p)).toBe(400);
    const created = await postSec(app, { name: secret });
    expect(created.statusCode).toBe(200);
    const dup = await postSec(app, { name: secret });
    expect([dup.statusCode, dup.json()]).toEqual([409, { code: 'duplicate_name' }]);
    const second = (await postSec(app, { name: '晚间' })).json() as { id: string };
    const dupPatch = await app.inject({ method: 'PATCH', url: `/api/task-sections/${second.id}`, payload: { name: secret } });
    expect([dupPatch.statusCode, dupPatch.json()]).toEqual([409, { code: 'duplicate_name' }]);
    expect((await app.inject({ method: 'PATCH', url: '/api/task-sections/missing', payload: { name: '新' } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: '/api/task-sections/missing' })).statusCode).toBe(404);
    expect(logs.join(' ')).not.toContain(secret);
  }));
});

describe('POST/PATCH /api/tasks sectionId and PUT /api/tasks/order', () => {
  it('validates sectionId on POST/PATCH and inherits/updates layout across repeat splits', () => withApp(async ({ app }) => {
    const s1 = (await postSec(app, { name: '晨读' })).json() as { id: string };
    const s2 = (await postSec(app, { name: '晚练' })).json() as { id: string };
    expect((await postTask(app, { sectionId: 'bad-id' })).statusCode).toBe(400);
    expect((await postTask(app, { sectionId: randomUUID() })).statusCode).toBe(404);
    const t = (await postTask(app, { title: '背诵', sectionId: s1.id })).json() as { id: string };
    expect((await putOrder(app, { sectionId: s1.id, orderedIds: [t.id], movedId: t.id })).statusCode).toBe(200);
    const split = await app.inject({ method: 'PATCH', url: `/api/tasks/${t.id}`, payload: { day: '2026-12-03', scope: 'onward', title: '新版' } });
    expect(split.statusCode).toBe(200);
    expect((await getDay(app, '2026-12-03')).days[0].tasks[0]).toMatchObject({ id: split.json().id, sectionId: s1.id, manualOrder: 0 });
    const move = await app.inject({ method: 'PATCH', url: `/api/tasks/${split.json().id}`, payload: { day: '2026-12-04', scope: 'onward', sectionId: s2.id } });
    expect(move.statusCode).toBe(200);
    expect((await getDay(app, '2026-12-04')).days[0].tasks[0]).toMatchObject({ id: move.json().id, sectionId: s2.id, manualOrder: null });
    expect((await getDay(app, '2026-12-03')).days[0].tasks[0]).toMatchObject({ sectionId: s1.id, manualOrder: 0 });
  }));

  it('persists PUT /api/tasks/order atomically and handles concurrent sibling deletion', () => withApp(async ({ app }) => {
    const s = (await postSec(app, { name: '数学' })).json() as { id: string };
    const a = (await postTask(app, { title: '口算10' })).json() as { id: string };
    const b = (await postTask(app, { title: '口算2', sectionId: s.id })).json() as { id: string };
    const init = await getDay(app);
    expect(init.sections).toEqual([s]);
    expect(init.days[0].tasks.map((t) => t.id)).toEqual([b.id, a.id]);
    const res = await putOrder(app, { sectionId: s.id, orderedIds: [a.id, randomUUID(), b.id], movedId: a.id });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ sectionId: s.id, orderedIds: [a.id, b.id] });
    expect((await getDay(app)).days[0].tasks.map((t) => [t.id, t.sectionId, t.manualOrder]))
      .toEqual([[a.id, s.id, 0], [b.id, s.id, 1]]);
  }));

  it('rejects malformed, empty, duplicate, oversized, or missing order payloads', () => withApp(async ({ app }) => {
    const id = randomUUID();
    const bads = [
      { sectionId: null, orderedIds: [] },
      { sectionId: null, orderedIds: [id, id] },
      { sectionId: null, orderedIds: ['bad'] },
      { sectionId: 'bad', orderedIds: [id] },
      { sectionId: null, orderedIds: [id], movedId: 'bad' },
      { sectionId: null, orderedIds: [id], extra: true },
      { sectionId: null, orderedIds: Array.from({ length: 501 }, () => randomUUID()) },
    ];
    for (const p of bads) expect((await putOrder(app, p)).statusCode, JSON.stringify(p)).toBe(400);
    expect((await putOrder(app, { sectionId: randomUUID(), orderedIds: [id] })).statusCode).toBe(404);
    expect((await putOrder(app, { sectionId: null, orderedIds: [id], movedId: randomUUID() })).statusCode).toBe(404);
  }));

  it('preserves another device section move on stale PUT /api/tasks/order (B5)', () => withApp(async ({ app }) => {
    const s = (await postSec(app, { name: '晨读' })).json() as { id: string };
    const a = (await postTask(app, { title: 'Alpha' })).json() as { id: string };
    const b = (await postTask(app, { title: 'Beta' })).json() as { id: string };
    expect((await putOrder(app, { sectionId: s.id, orderedIds: [a.id], movedId: a.id })).statusCode).toBe(200);
    const stale = await putOrder(app, { sectionId: null, orderedIds: [b.id, a.id], movedId: b.id });
    expect(stale.statusCode).toBe(200);
    expect(stale.json()).toEqual({ sectionId: null, orderedIds: [b.id] });
    const rows = (await getDay(app)).days[0].tasks;
    expect(rows.find((t) => t.id === a.id)).toMatchObject({ sectionId: s.id, manualOrder: 0 });
    expect(rows.find((t) => t.id === b.id)).toMatchObject({ sectionId: null, manualOrder: 0 });
  }));
});
