import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../backend/src/server';
import { openDb, type Db } from '../../backend/src/store/db';
import { testConfig } from '../../backend/src/test-config';
import { TaskRequestError, type Task } from '../../web/src/today/api';
import { addDays } from '../../web/src/today/days';
import { buildRequest, formFor, type FormRequest } from '../../web/src/today/form';
import { OnwardAlreadySavedError, sendIdempotentForm, type LastSubmittedForm } from '../../web/src/today/parent-idempotency';
import { newClientUuid } from '../../web/src/today/write-meta';
import { rng } from './task-sync.helper';

let db: Db;
let app: FastifyInstance;

beforeAll(async () => {
  db = openDb(':memory:');
  app = await buildServer({ db, config: testConfig({}), pickBrain: () => ({ missing: 'X' }), brainFor: () => ({ missing: 'X' }) });
});
afterAll(async () => { await app.close(); db.close(); });

const EDIT_DAY = '2026-12-30';
const RANGE_FROM = addDays(EDIT_DAY, -2);
const RANGE_TO = addDays(EDIT_DAY, 10);

const clearTasks = () => { db.exec('DELETE FROM task_days; DELETE FROM task_series'); };
const taskById = (id: string) => db.prepare('SELECT id, title, detail, subject FROM task_series WHERE id = ?').get(id) as { id: string; title: string; detail: string; subject: string } | undefined;
const rangeDays = async () => ((await app.inject({ method: 'GET', url: `/api/tasks?from=${RANGE_FROM}&to=${RANGE_TO}` })).json() as { days: { day: string; tasks: Task[] }[] }).days;

const injectSend = async (req: FormRequest): Promise<{ id?: string }> => {
  const res = await app.inject({ method: req.method, url: req.url, payload: req.payload });
  const body = res.json() as { id?: string; code?: string };
  if (res.statusCode >= 400) throw new TaskRequestError(res.statusCode, body.code);
  return body;
};

const reqFor = (day: string, task: Task | undefined, title: string, scope: 'day' | 'onward') =>
  buildRequest({ ...formFor(day, task), title, ...(task && task.repeat !== 'none' ? { scope } : {}) }, day, task).request!;

const makeFamily = async (title: string): Promise<Task> => {
  clearTasks();
  return (await injectSend({
    method: 'POST', url: '/api/tasks',
    payload: { title, subject: 'math', detail: '', repeat: 'daily', weekdays: [], startDay: RANGE_FROM, endDay: null },
  })) as Task;
};

const assertFamilyRange = async (label: string, origTitle: string, expectedDay: string, expectedLater: string | readonly string[]) => {
  const days = await rangeDays();
  expect(days.length, `${label} day count`).toBe(13);
  for (const d of days) {
    expect(d.tasks.length, `${label} ${d.day} count`).toBe(1);
    const title = d.tasks[0]!.title;
    if (d.day < EDIT_DAY) expect(title, `${label} ${d.day}`).toBe(origTitle);
    else if (d.day === EDIT_DAY) expect(title, `${label} ${d.day}`).toBe(expectedDay);
    else if (typeof expectedLater === 'string') expect(title, `${label} ${d.day}`).toBe(expectedLater);
    else expect(expectedLater, `${label} ${d.day} unexpected ${title}`).toContain(title);
  }
  const laterSet = new Set(days.filter((d) => d.day > EDIT_DAY).map((d) => d.tasks[0]!.title));
  expect(laterSet.size, `${label} inconsistent later days`).toBe(1);
};

type Step = readonly [scope: 'day' | 'onward', title: string, lostAfterWrite: boolean];

const makeStepSend = (lost: boolean, getLast: () => LastSubmittedForm | undefined) => async (req: FormRequest) => {
  const last = getLast();
  const isProbe = Boolean(last && (
    JSON.stringify(req.payload) === JSON.stringify(last.request.payload)
    || (last.laterRequest && JSON.stringify(req.payload) === JSON.stringify(last.laterRequest.payload))
  ));
  const body = await injectSend(req);
  // Only lose the new step's writes; allow idempotency probes from earlier lost steps to resolve.
  if (lost && !isProbe) throw new TaskRequestError(500);
  return body;
};

const runScript = async (label: string, steps: readonly Step[], expectOutcome: 'saved' | 'refused', expectDay: string, expectLater: string | readonly string[]) => {
  const orig = 'old';
  const task = await makeFamily(orig);
  const clientId = newClientUuid();
  let last: LastSubmittedForm | undefined;
  let lastOut: 'saved' | 'refused' | 'other' = 'other';
  for (const [scope, title, lost] of steps) {
    try {
      await sendIdempotentForm(makeStepSend(lost, () => last), reqFor(EDIT_DAY, task, title, scope), clientId, last, (n) => { last = n; });
      lastOut = 'saved';
    } catch (err) { lastOut = err instanceof OnwardAlreadySavedError ? 'refused' : 'other'; }
  }
  expect(lastOut, label).toBe(expectOutcome);
  await assertFamilyRange(label, orig, expectDay, expectLater);
};

const runAllDeterministicScripts = async () => {
  const scripts: [string, Step[], 'saved' | 'refused', string, string][] = [
    ['day->onward same', [['day', 'A', true], ['onward', 'A', false]], 'saved', 'A', 'A'],
    ['day->onward new', [['day', 'A', true], ['onward', 'B', false]], 'saved', 'B', 'B'],
    ['onward->day same', [['onward', 'A', true], ['day', 'A', false]], 'refused', 'A', 'A'],
    ['onward->day new', [['onward', 'A', true], ['day', 'B', false]], 'refused', 'A', 'A'],
    ['day->day new', [['day', 'A', true], ['day', 'B', false]], 'saved', 'B', 'old'],
    ['onward->onward new', [['onward', 'A', true], ['onward', 'B', false]], 'saved', 'B', 'B'],
    ['day>onward>day', [['day', 'A', true], ['onward', 'A', true], ['day', 'A', false]], 'refused', 'A', 'A'],
    ['day>onward>onward B', [['day', 'A', true], ['onward', 'A', true], ['onward', 'B', false]], 'saved', 'B', 'B'],
    ['day>onward>onward A>A', [['day', 'A', true], ['onward', 'A', true], ['onward', 'A', false], ['onward', 'A', false]], 'saved', 'A', 'A'],
    ['day>day>day C', [['day', 'A', true], ['day', 'B', true], ['day', 'C', false]], 'saved', 'C', 'old'],
    ['onward>onward>onward C', [['onward', 'A', true], ['onward', 'B', true], ['onward', 'C', false]], 'saved', 'C', 'C'],
    ['day>day B>day A', [['day', 'A', true], ['day', 'B', true], ['day', 'A', false]], 'saved', 'A', 'old'],
    ['onward>onward B>onward A', [['onward', 'A', true], ['onward', 'B', true], ['onward', 'A', false]], 'saved', 'A', 'A'],
    ['day>onward B>onward C>onward B', [['day', 'A', true], ['onward', 'B', true], ['onward', 'C', true], ['onward', 'B', false]], 'saved', 'B', 'B'],
  ];
  for (const [label, steps, out, d, l] of scripts) await runScript(label, steps, out, d, l);
};

const makeFlakySend = (rand: () => number, forceDropFirst: { left: boolean }) =>
  async (req: FormRequest): Promise<{ id?: string }> => {
    const r = rand();
    if (!forceDropFirst.left && r < 0.25) throw new TaskRequestError(500);
    const body = await injectSend(req);
    if (forceDropFirst.left || r < 0.65) { forceDropFirst.left = false; throw new TaskRequestError(500); }
    return body;
  };

const retryAdd = async (day: string, initialTitle: string, rand: () => number) => {
  clearTasks();
  const clientId = newClientUuid();
  let last: LastSubmittedForm | undefined;
  let title = initialTitle;
  const send = makeFlakySend(rand, { left: true });
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (attempt > 0 && rand() < 0.5) title = `${initialTitle}-改${attempt}`;
    try {
      const saved = await sendIdempotentForm(send, reqFor(day, undefined, title, 'day'), clientId, last, (info) => { last = info; });
      return { savedId: saved.id!, finalTitle: title };
    } catch { /* retry */ }
  }
  const saved = await sendIdempotentForm(injectSend, reqFor(day, undefined, title, 'day'), clientId, last, (info) => { last = info; });
  return { savedId: saved.id!, finalTitle: title };
};

const assertRefusedRange = async (label: string, origTitle: string, onwardTitles: Set<string>) => {
  const days = await rangeDays();
  const curDay = days.find((d) => d.day === EDIT_DAY)!.tasks[0]!.title;
  await assertFamilyRange(label, origTitle, curDay, [...onwardTitles]);
};

const tryEditOnce = async (
  send: typeof injectSend, task: Task, origTitle: string, title: string, scope: 'day' | 'onward',
  clientId: string, state: { last?: LastSubmittedForm }, onwardTitles: Set<string>, label: string, final: boolean,
): Promise<boolean> => {
  try {
    await sendIdempotentForm(send, reqFor(EDIT_DAY, task, title, scope), clientId, state.last, (info) => { state.last = info; });
    await assertFamilyRange(label, origTitle, title, scope === 'onward' ? title : origTitle);
    return true;
  } catch (err) {
    if (final) expect(err, label).toBeInstanceOf(OnwardAlreadySavedError);
    if (!(err instanceof OnwardAlreadySavedError)) return false;
    await assertRefusedRange(label, origTitle, onwardTitles);
    return true;
  }
};

const retryEdit = async (seed: number, task: Task, origTitle: string, initialTitle: string, rand: () => number) => {
  const clientId = newClientUuid();
  const state: { last?: LastSubmittedForm } = {};
  let title = initialTitle;
  let scope: 'day' | 'onward' = rand() < 0.5 ? 'day' : 'onward';
  const onwardTitles = new Set<string>([origTitle]);
  const send = makeFlakySend(rand, { left: true });
  for (let attempt = 0; attempt < 8; attempt += 1) {
    if (attempt > 0 && rand() < 0.6) title = `${initialTitle}-改${attempt}`;
    scope = rand() < 0.5 ? 'day' : 'onward';
    if (scope === 'onward') onwardTitles.add(title);
    if (await tryEditOnce(send, task, origTitle, title, scope, clientId, state, onwardTitles, `seed=${seed} try=${attempt}`, false)) return;
  }
  await tryEditOnce(injectSend, task, origTitle, title, scope, clientId, state, onwardTitles, `seed=${seed} final`, true);
};

describe('T162 idempotent task add and edit with lost answers', () => {
  it('never creates duplicate tasks and stores the newest text across 80 seeded histories', { meta: { guards: ['R397.14'] }, timeout: 20_000 }, async () => {
    await runAllDeterministicScripts();
    for (let seed = 1; seed <= 80; seed += 1) {
      const rand = rng(seed);
      const added = await retryAdd(RANGE_FROM, `添加${seed}`, rand);
      const addCount = Number((db.prepare('SELECT COUNT(*) AS n FROM task_series').get() as { n: number }).n);
      expect(addCount, `seed=${seed} add duplicated`).toBe(1);
      expect(taskById(added.savedId)?.title, `seed=${seed} add title`).toBe(added.finalTitle);
      const origTitle = `重复${seed}`;
      const created = await makeFamily(origTitle);
      await retryEdit(seed, created, origTitle, `修改${seed}`, rand);
    }
  });
});
