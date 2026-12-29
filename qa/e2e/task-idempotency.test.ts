import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../backend/src/server';
import { openDb, type Db } from '../../backend/src/store/db';
import { testConfig } from '../../backend/src/test-config';
import { TaskRequestError, type Task } from '../../web/src/today/api';
import { buildRequest, formFor, type FormRequest } from '../../web/src/today/form';
import { sendIdempotentForm, type LastSubmittedForm } from '../../web/src/today/parent-idempotency';
import { newClientUuid } from '../../web/src/today/write-meta';
import { rng } from './task-sync.helper';

let db: Db;
let app: FastifyInstance;

beforeAll(async () => {
  db = openDb(':memory:');
  app = await buildServer({ db, config: testConfig({}), pickBrain: () => ({ missing: 'X' }), brainFor: () => ({ missing: 'X' }) });
});
afterAll(async () => { await app.close(); db.close(); });

const seriesCount = () => Number((db.prepare('SELECT COUNT(*) AS n FROM task_series').get() as { n: number }).n);
const taskById = (id: string) => db.prepare('SELECT id, title, detail, subject FROM task_series WHERE id = ?').get(id) as { id: string; title: string; detail: string; subject: string } | undefined;

const injectSend = async (req: FormRequest): Promise<{ id?: string }> => {
  const res = await app.inject({ method: req.method, url: req.url, payload: req.payload });
  const body = res.json() as { id?: string; code?: string };
  if (res.statusCode >= 400) throw new TaskRequestError(res.statusCode, body.code);
  return body;
};

const makeFlakySend = (rand: () => number, forceDropFirst: { left: boolean }) =>
  async (req: FormRequest): Promise<{ id?: string }> => {
    const r = rand();
    if (!forceDropFirst.left && r < 0.25) throw new TaskRequestError(500);
    const body = await injectSend(req);
    if (forceDropFirst.left || r < 0.65) { forceDropFirst.left = false; throw new TaskRequestError(500); }
    return body;
  };

const reqFor = (day: string, task: Task | undefined, title: string, scope: 'day' | 'onward') =>
  buildRequest({ ...formFor(day, task), title, ...(task && task.repeat !== 'none' ? { scope } : {}) }, day, task).request!;

const retryUntilSaved = async (day: string, task: Task | undefined, initialTitle: string, rand: () => number) => {
  const clientId = newClientUuid();
  let last: LastSubmittedForm | undefined;
  let title = initialTitle;
  const send = makeFlakySend(rand, { left: true });
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (attempt > 0 && rand() < 0.5) title = `${initialTitle}-改${attempt}`;
    const req = reqFor(day, task, title, rand() < 0.5 ? 'day' : 'onward');
    try {
      const saved = await sendIdempotentForm(send, req, clientId, last, (info) => { last = info; });
      return { savedId: saved.id!, finalTitle: title };
    } catch { /* retry loop */ }
  }
  const saved = await sendIdempotentForm(injectSend, reqFor(day, task, title, 'day'), clientId, last, (info) => { last = info; });
  return { savedId: saved.id!, finalTitle: title };
};

describe('T162 idempotent task add and edit with lost answers', () => {
  it('never creates duplicate tasks and stores the newest text across 80 seeded histories', { meta: { guards: ['R397.14'] }, timeout: 20_000 }, async () => {
    for (let seed = 1; seed <= 80; seed += 1) {
      const rand = rng(seed);
      const day = '2026-12-28';
      const beforeAdd = seriesCount();
      const added = await retryUntilSaved(day, undefined, `添加${seed}`, rand);
      expect(seriesCount(), `seed=${seed} add duplicated`).toBe(beforeAdd + 1);
      expect(taskById(added.savedId)?.title, `seed=${seed} add title`).toBe(added.finalTitle);
      const created = (await injectSend({
        method: 'POST', url: '/api/tasks',
        payload: { title: `重复${seed}`, subject: 'math', detail: '', repeat: 'daily', weekdays: [], startDay: day, endDay: null },
      })) as Task;
      const beforeEdit = seriesCount();
      const edited = await retryUntilSaved('2026-12-30', created, `修改${seed}`, rand);
      expect(seriesCount(), `seed=${seed} edit duplicated`).toBe(beforeEdit + 1);
      expect(taskById(edited.savedId)?.title, `seed=${seed} edit title`).toBe(edited.finalTitle);
    }
  });
});
