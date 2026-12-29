import { afterAll, beforeAll, expect } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../backend/src/server';
import { openDb, type Db } from '../../backend/src/store/db';
import { testConfig } from '../../backend/src/test-config';
import { TaskRequestError, type Task } from '../../web/src/today/api';
import { buildRequest, formFor, type FormDraft, type FormRequest } from '../../web/src/today/form';
import { DAY_ALREADY_SAVED_MSG, DayAlreadySavedError, OnwardAlreadySavedError, sendIdempotentForm, sentFormKeys, type LastSubmittedForm } from '../../web/src/today/parent-idempotency';
import { newClientUuid } from '../../web/src/today/write-meta';

export const DAY = '2026-03-04';
export const NEXT = '2026-03-05';

let db: Db;
let app: FastifyInstance;

beforeAll(async () => {
  db = openDb(':memory:');
  app = await buildServer({ db, config: testConfig({}), pickBrain: () => ({ missing: 'X' }), brainFor: () => ({ missing: 'X' }) });
});
afterAll(async () => { await app.close(); db.close(); });

export const reset = () => { db.exec('DELETE FROM task_days; DELETE FROM task_series'); };

export const createTask = async (payload: object): Promise<Task> => {
  reset();
  await app.inject({ method: 'POST', url: '/api/tasks', payload });
  const list = (await app.inject({ url: `/api/tasks?from=${DAY}&to=${DAY}` })).json() as { days: { tasks: Task[] }[] };
  return list.days[0]!.tasks[0]!;
};

export const dayTasks = async (d: string) =>
  ((await app.inject({ url: `/api/tasks?from=${d}&to=${d}` })).json() as { days: { tasks: Task[] }[] }).days[0]!.tasks;

type Mode = 'ok' | 'lost' | 'drop';
type Session = { task?: Task; clientId: string; last?: LastSubmittedForm; sent: FormRequest[]; feedback: string; code?: string; closed: number };
export const newSession = (task?: Task): Session => ({ task, clientId: newClientUuid(), sent: [], feedback: '', closed: 0 });

const makeSend = (s: Session, modes: readonly Mode[]) => {
  let i = 0;
  return async (q: FormRequest) => {
    const mode = modes[i++] ?? 'ok';
    s.sent.push(q);
    if (mode === 'drop') throw new TypeError('dropped');
    const r = await app.inject({ method: q.method, url: q.url, payload: q.payload as object });
    if (mode === 'lost') throw new TypeError('lost');
    if (r.statusCode !== 200) throw new TaskRequestError(r.statusCode, (r.json() as { code?: string }).code);
    return r.json() as { id?: string };
  };
};

export const runTry = async (s: Session, draft: FormDraft, modes: readonly Mode[]) => {
  const built = buildRequest(draft, DAY, s.task, sentFormKeys(s.last));
  if (!built.request) return { skipped: true as const };
  try {
    await sendIdempotentForm(makeSend(s, modes) as never, built.request, s.clientId, s.last, (x) => { s.last = x; });
    s.feedback = '已保存。'; s.closed += 1;
  } catch (err) {
    s.feedback = err instanceof OnwardAlreadySavedError ? err.message : '没有保存好。请再试一次。';
    s.code = err instanceof TaskRequestError ? err.code : undefined;
    if (err instanceof DayAlreadySavedError) expect(err.message).toBe(DAY_ALREADY_SAVED_MSG);
  }
  return { skipped: false as const };
};

export const baseDaily = (extra: object = {}) => ({
  title: 'AAA', subject: 'math', detail: 'old', repeat: 'daily', weekdays: [], startDay: '2026-03-02', endDay: null, ...extra,
});

export const recordDay = async (task: Task, day: string) => {
  await app.inject({ method: 'PUT', url: `/api/tasks/${task.id}/days/${day}`, payload: { done: true, note: '记录' } });
};

export const deleteDay = async (task: Task, day: string) => {
  await app.inject({ method: 'POST', url: `/api/tasks/${task.id}/delete`, payload: { day, scope: 'day' } });
};
