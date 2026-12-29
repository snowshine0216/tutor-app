import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../backend/src/server';
import { openDb, type Db } from '../../backend/src/store/db';
import { testConfig } from '../../backend/src/test-config';
import { TaskRequestError, type Task } from '../../web/src/today/api';
import { buildRequest, formFor, type FormDraft, type FormRequest } from '../../web/src/today/form';
import { DAY_ALREADY_SAVED_MSG, DayAlreadySavedError, OnwardAlreadySavedError, sendIdempotentForm, sentFormKeys, type LastSubmittedForm } from '../../web/src/today/parent-idempotency';
import { newClientUuid } from '../../web/src/today/write-meta';

const DAY = '2026-03-04';
const NEXT = '2026-03-05';

let db: Db;
let app: FastifyInstance;

beforeAll(async () => {
  db = openDb(':memory:');
  app = await buildServer({ db, config: testConfig({}), pickBrain: () => ({ missing: 'X' }), brainFor: () => ({ missing: 'X' }) });
});
afterAll(async () => { await app.close(); db.close(); });

const reset = () => { db.exec('DELETE FROM task_days; DELETE FROM task_series'); };

const createTask = async (payload: object): Promise<Task> => {
  reset();
  await app.inject({ method: 'POST', url: '/api/tasks', payload });
  const list = (await app.inject({ url: `/api/tasks?from=${DAY}&to=${DAY}` })).json() as { days: { tasks: Task[] }[] };
  return list.days[0]!.tasks[0]!;
};

const dayTasks = async (d: string) =>
  ((await app.inject({ url: `/api/tasks?from=${d}&to=${d}` })).json() as { days: { tasks: Task[] }[] }).days[0]!.tasks;

type Mode = 'ok' | 'lost' | 'drop';
type Session = { task?: Task; clientId: string; last?: LastSubmittedForm; sent: FormRequest[]; feedback: string; closed: number };
const newSession = (task?: Task): Session => ({ task, clientId: newClientUuid(), sent: [], feedback: '', closed: 0 });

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

const runTry = async (s: Session, draft: FormDraft, modes: readonly Mode[]) => {
  const built = buildRequest(draft, DAY, s.task, sentFormKeys(s.last));
  if (!built.request) return { skipped: true as const };
  try {
    await sendIdempotentForm(makeSend(s, modes) as never, built.request, s.clientId, s.last, (x) => { s.last = x; });
    s.feedback = '已保存。'; s.closed += 1;
  } catch (err) {
    s.feedback = err instanceof OnwardAlreadySavedError ? err.message : '没有保存好。请再试一次。';
    if (err instanceof DayAlreadySavedError) expect(err.message).toBe(DAY_ALREADY_SAVED_MSG);
  }
  return { skipped: false as const };
};

const checkRevertField = async (
  name: string, base: object, first: Partial<FormDraft>, second: Partial<FormDraft>, check: (t: Task) => void,
) => {
  const task = await createTask(base);
  const s = newSession(task);
  const open = formFor(DAY, task);
  await runTry(s, { ...open, ...first }, ['lost']);
  expect(s.feedback, name).toBe('没有保存好。请再试一次。');
  const res = await runTry(s, { ...open, ...second }, ['ok']);
  expect(res.skipped, name).toBe(false);
  expect(s.feedback, name).toBe('已保存。');
  const [saved] = await dayTasks(DAY);
  expect(saved, name).toBeDefined();
  check(saved!);
};

const baseDaily = (extra: object = {}) => ({
  title: 'AAA', subject: 'math', detail: 'old', repeat: 'daily', weekdays: [], startDay: '2026-03-02', endDay: null, ...extra,
});

const checkAllFields = async () => {
  await checkRevertField('title', baseDaily({ repeat: 'none', startDay: DAY, detail: '' }),
    { title: 'AAA new', detail: 'p3' }, { title: 'AAA', detail: 'p3' }, (t) => { expect(t.title).toBe('AAA'); expect(t.detail).toBe('p3'); });
  await checkRevertField('subject', baseDaily({ repeat: 'none', startDay: DAY, detail: '' }),
    { subject: 'english', detail: 'p3' }, { subject: 'math', detail: 'p3' }, (t) => { expect(t.subject).toBe('math'); expect(t.detail).toBe('p3'); });
  await checkRevertField('detail', baseDaily({ repeat: 'none', startDay: DAY }),
    { detail: 'new', title: 'T2' }, { detail: 'old', title: 'T2' }, (t) => { expect(t.detail).toBe('old'); expect(t.title).toBe('T2'); });
  await checkRevertField('repeat', baseDaily(),
    { scope: 'onward', repeat: 'weekdays', detail: 'p3' }, { scope: 'onward', repeat: 'daily', detail: 'p3' }, (t) => { expect(t.repeat).toBe('daily'); expect(t.detail).toBe('p3'); });
  await checkRevertField('weekdays', baseDaily({ repeat: 'weekly', weekdays: [1, 3] }),
    { scope: 'onward', weekdays: [1, 3, 5], detail: 'p3' }, { scope: 'onward', weekdays: [1, 3], detail: 'p3' }, (t) => { expect(t.weekdays).toEqual([1, 3]); expect(t.detail).toBe('p3'); });
  await checkRevertField('endDay', baseDaily({ endDay: '2026-03-10' }),
    { scope: 'onward', endDay: '2026-03-20', detail: 'p3' }, { scope: 'onward', endDay: '2026-03-10', detail: 'p3' }, (t) => { expect(t.endDay).toBe('2026-03-10'); expect(t.detail).toBe('p3'); });
  await checkRevertField('endDay-null', baseDaily(),
    { scope: 'onward', endDay: '2026-03-20', detail: 'p3' }, { scope: 'onward', endDay: '', detail: 'p3' }, (t) => { expect(t.endDay).toBeNull(); expect(t.detail).toBe('p3'); });
};

const checkFullRevert = async () => {
  const t1 = await createTask(baseDaily({ repeat: 'none', startDay: DAY, detail: '' }));
  const s1 = newSession(t1);
  await runTry(s1, { ...formFor(DAY, t1), title: 'AAA new' }, ['lost']);
  const r1 = await runTry(s1, formFor(DAY, t1), ['ok']);
  expect(r1.skipped).toBe(false);
  expect(s1.feedback).toBe('已保存。');
  expect((await dayTasks(DAY))[0]?.title).toBe('AAA');
};

const checkRepeatedLost = async () => {
  const t2 = await createTask(baseDaily({ repeat: 'none', startDay: DAY, detail: '' }));
  const s2 = newSession(t2);
  await runTry(s2, { ...formFor(DAY, t2), title: 'AAA 1' }, ['lost']);
  await runTry(s2, { ...formFor(DAY, t2), title: 'AAA 2', detail: 'd1' }, ['ok', 'ok', 'lost']);
  await runTry(s2, { ...formFor(DAY, t2), title: 'AAA', detail: 'd2' }, ['lost']);
  await runTry(s2, { ...formFor(DAY, t2), title: 'AAA', detail: '' }, ['ok']);
  expect(s2.feedback).toBe('已保存。');
  expect((await dayTasks(DAY))[0]).toMatchObject({ title: 'AAA', detail: '' });
};

const checkUnstoredLoss = async () => {
  const t3 = await createTask(baseDaily({ repeat: 'none', startDay: DAY, detail: '' }));
  const s3 = newSession(t3);
  await runTry(s3, { ...formFor(DAY, t3), title: 'AAA 1' }, ['drop']);
  await runTry(s3, { ...formFor(DAY, t3), title: 'AAA', detail: 'p3' }, ['ok']);
  expect((await dayTasks(DAY))[0]).toMatchObject({ title: 'AAA', detail: 'p3' });
  const t4 = await createTask(baseDaily({ repeat: 'none', startDay: DAY, detail: '' }));
  const s4 = newSession(t4);
  await runTry(s4, { ...formFor(DAY, t4), title: 'AAA 1' }, ['drop']);
  expect((await runTry(s4, formFor(DAY, t4), ['ok'])).skipped).toBe(false);
  expect((await dayTasks(DAY))[0]?.title).toBe('AAA');
};

const checkFullRevertAndSequences = async () => { await checkFullRevert(); await checkRepeatedLost(); await checkUnstoredLoss(); };

const checkPostEmptiedField = async () => {
  reset();
  const s = newSession();
  const base = { ...formFor(DAY), title: '新任务', detail: '说明1', repeat: 'daily' as const, endDay: '2026-03-10' };
  await runTry(s, base, ['lost']);
  await runTry(s, { ...base, detail: '', endDay: '' }, ['ok']);
  expect(s.feedback).toBe('已保存。');
  const tasks = await dayTasks(DAY);
  expect(tasks).toHaveLength(1);
  expect(tasks[0]).toMatchObject({ title: '新任务', detail: '', endDay: null });
};

const checkDayToOnwardNone = async () => {
  const task = await createTask(baseDaily({ title: 'BBB', detail: '' }));
  const s = newSession(task);
  await runTry(s, { ...formFor(DAY, task), title: 'BBB new', scope: 'day' }, ['lost']);
  const beforeCount = s.sent.length;
  await runTry(s, { ...formFor(DAY, task), title: 'BBB new', scope: 'onward', repeat: 'none' }, ['ok']);
  expect(s.feedback).toBe(DAY_ALREADY_SAVED_MSG);
  expect(s.closed).toBe(0);
  expect(s.sent.length).toBe(beforeCount + 2);
  expect((await dayTasks(NEXT)).map((t) => t.title)).toEqual(['BBB']);
};

const checkDayToOnwardOtherRepeats = async () => {
  for (const [repeat, weekdays] of [['daily', []], ['weekdays', []], ['weekly', [4]]] as const) {
    const task = await createTask(baseDaily({ title: 'CCC', detail: '' }));
    const s = newSession(task);
    await runTry(s, { ...formFor(DAY, task), title: 'CCC 1', scope: 'day' }, ['lost']);
    await runTry(s, { ...formFor(DAY, task), title: 'CCC 2', scope: 'onward', repeat, weekdays: [...weekdays] }, ['ok']);
    expect(s.feedback, repeat).toBe('已保存。');
    expect(await dayTasks(DAY), repeat).toHaveLength(1);
    expect(await dayTasks(NEXT), repeat).toHaveLength(1);
    expect((await dayTasks(NEXT))[0], repeat).toMatchObject({ title: 'CCC 2', repeat });
  }
};

describe('T162 form revert and day->onward one-off repair', () => {
  it('sends reverted fields, handles full revert, repeated lost answers, unstored loss, and emptied add fields', { meta: { guards: ['R397.19'] } }, async () => {
    await checkAllFields();
    await checkFullRevertAndSequences();
    await checkPostEmptiedField();
  });

  it('refuses day->onward with repeat none after a lost day edit while keeping other repeats working', { meta: { guards: ['R397.20'] } }, async () => {
    await checkDayToOnwardNone();
    await checkDayToOnwardOtherRepeats();
  });
});
