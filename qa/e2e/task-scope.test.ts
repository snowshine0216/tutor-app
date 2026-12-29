import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../backend/src/server';
import { openDb, type Db } from '../../backend/src/store/db';
import { testConfig } from '../../backend/src/test-config';
import { TaskRequestError } from '../../web/src/today/api';
import { OnwardAlreadySavedError, sendIdempotentForm, type LastSubmittedForm } from '../../web/src/today/parent-idempotency';
import type { FormRequest } from '../../web/src/today/form';

let db: Db;
let app: FastifyInstance;

beforeAll(async () => {
  db = openDb(':memory:');
  app = await buildServer({ db, config: testConfig({}), pickBrain: () => ({ missing: 'X' }), brainFor: () => ({ missing: 'X' }) });
});
afterAll(async () => { await app.close(); db.close(); });

const real = async (req: FormRequest) => {
  const r = await app.inject({ method: req.method, url: req.url, payload: req.payload });
  if (r.statusCode >= 400) throw new TaskRequestError(r.statusCode, (r.json() as { code?: string }).code);
  return r.json() as { id?: string };
};

const titles = async () => {
  const res = (await app.inject({ method: 'GET', url: '/api/tasks?from=2026-12-28&to=2026-12-31' })).json() as { days: { tasks: { title: string }[] }[] };
  return res.days.map((d) => d.tasks.map((t) => t.title).join('+')).join(' | ');
};

const setup = async (repeat: 'daily' | 'weekly' = 'daily') => {
  db.exec('DELETE FROM task_days; DELETE FROM task_series');
  const created = await real({
    method: 'POST', url: '/api/tasks',
    payload: { id: randomUUID(), title: 'old', subject: 'math', detail: '', repeat, weekdays: repeat === 'weekly' ? [2] : [], startDay: '2026-12-28' },
  } as FormRequest);
  return created.id!;
};

const runCase = async (first: 'day' | 'onward', second: 'day' | 'onward', title2: string) => {
  const id = await setup();
  let last: LastSubmittedForm | undefined;
  const rec = (n: LastSubmittedForm) => { last = n; };
  const cid = randomUUID();
  const req = (scope: 'day' | 'onward', title: string) => ({ method: 'PATCH', url: `/api/tasks/${id}`, payload: { day: '2026-12-29', scope, title } } as FormRequest);
  await sendIdempotentForm(async (r) => { await real(r); throw new TaskRequestError(500); }, req(first, 'new'), cid, last, rec).catch(() => undefined);
  const outcome = await sendIdempotentForm(real, req(second, title2), cid, last, rec)
    .then(() => 'saved', (err: unknown) => err instanceof OnwardAlreadySavedError ? 'onward_error' : 'other_error');
  return { outcome, titles: await titles() };
};

describe('T162 scope change after a lost answer', () => {
  it('propagates day->onward, refuses onward->day with OnwardAlreadySavedError, and keeps same scope', { meta: { guards: ['R397.16'] } }, async () => {
    expect(await runCase('day', 'onward', 'new')).toEqual({ outcome: 'saved', titles: 'old | new | new | new' });
    expect(await runCase('day', 'onward', 'new2')).toEqual({ outcome: 'saved', titles: 'old | new2 | new2 | new2' });
    expect(await runCase('onward', 'day', 'new')).toEqual({ outcome: 'onward_error', titles: 'old | new | new | new' });
    expect(await runCase('onward', 'day', 'new2')).toEqual({ outcome: 'onward_error', titles: 'old | new | new | new' });
    expect(await runCase('day', 'day', 'new2')).toEqual({ outcome: 'saved', titles: 'old | new2 | old | old' });
    expect(await runCase('onward', 'onward', 'new2')).toEqual({ outcome: 'saved', titles: 'old | new2 | new2 | new2' });
  });
});
