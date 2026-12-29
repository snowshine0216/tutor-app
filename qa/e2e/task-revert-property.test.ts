import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../backend/src/server';
import { openDb, type Db } from '../../backend/src/store/db';
import { testConfig } from '../../backend/src/test-config';
import { TaskRequestError, type Task } from '../../web/src/today/api';
import { addDays, weekdayIndex } from '../../web/src/today/days';
import { buildRequest, formFor, type FormDraft, type FormRequest } from '../../web/src/today/form';
import { OnwardAlreadySavedError, sendIdempotentForm, sentFormKeys, type LastSubmittedForm } from '../../web/src/today/parent-idempotency';
import { newClientUuid } from '../../web/src/today/write-meta';

const BASE = '2026-03-02';
const FROM = '2026-02-23';
const TO = '2026-04-05';
const SEEDS = 2000;
const SUBJECTS = ['math', 'chinese', 'english', 'other'] as const;
const REPEATS = ['none', 'daily', 'weekdays', 'weekly'] as const;

let db: Db;
let app: FastifyInstance;

beforeAll(async () => {
  db = openDb(':memory:');
  app = await buildServer({ db, config: testConfig({}), pickBrain: () => ({ missing: 'X' }), brainFor: () => ({ missing: 'X' }) });
});
afterAll(async () => { await app.close(); db.close(); });

const rng = (seed: number) => {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const clear = () => { db.exec('DELETE FROM task_days; DELETE FROM task_series'); };
const readRange = async () =>
  ((await app.inject({ url: `/api/tasks?from=${FROM}&to=${TO}` })).json() as { days: { day: string; tasks: Task[] }[] }).days;
const recordSnap = (days: { day: string; tasks: Task[] }[], beforeDay: string) =>
  JSON.stringify(days.filter((d) => d.day < beforeDay).map((d) => [d.day, d.tasks.map((t) => [t.title, t.subject, t.detail, t.done, t.minutes, t.difficulty, t.note])]));
const makeWeekdays = (pick: (k: number) => number, anchorDay: string) => {
  const must = weekdayIndex(anchorDay) + 1;
  return [1, 2, 3, 4, 5, 6, 7].filter((d) => d === must || pick(2) === 1);
};

const seedTask = async (pick: (k: number) => number, day: string): Promise<Task | undefined> => {
  clear();
  const repeat = REPEATS[pick(4)]!;
  const startDay = repeat === 'none' ? day : addDays(day, -pick(7));
  const id = newClientUuid();
  const weekdays = repeat === 'weekly' ? makeWeekdays(pick, day) : [];
  const endDay = repeat !== 'none' && pick(3) === 0 ? addDays(day, 2 + pick(14)) : null;
  const res = await app.inject({ method: 'POST', url: '/api/tasks', payload: { id, title: 'orig', subject: 'math', detail: 'd0', repeat, weekdays, startDay, endDay } });
  if (res.statusCode !== 200) return undefined;
  for (let i = -7; i <= 0; i += 1) {
    if (pick(3) === 0) await app.inject({ method: 'PUT', url: `/api/tasks/${id}/days/${addDays(day, i)}`, payload: { done: true, minutes: 10, note: `r${i}` } });
  }
  return (await readRange()).find((x) => x.day === day)?.tasks[0];
};

const mutateDraft = (pick: (k: number) => number, draft: FormDraft, opened: FormDraft, day: string, task: Task, step: number): FormDraft => {
  const mode = pick(10);
  if (mode === 0) return { ...opened, scope: draft.scope };
  if (mode === 1) return { ...draft, title: pick(2) ? opened.title : `t${step}` };
  if (mode === 2) return { ...draft, subject: pick(2) ? opened.subject : SUBJECTS[pick(4)]! };
  if (mode === 3) return { ...draft, detail: pick(2) ? opened.detail : `x${step}` };
  if (mode === 4 && task.repeat !== 'none') return { ...draft, scope: draft.scope === 'day' ? 'onward' : 'day' };
  if (mode === 5) return { ...draft, title: `t${step}`, detail: `x${step}`, subject: SUBJECTS[pick(4)]! };
  if (mode === 6 && draft.scope === 'onward') return { ...draft, repeat: REPEATS[pick(4)]!, weekdays: makeWeekdays(pick, day) };
  if (mode === 7 && draft.scope === 'onward') return { ...draft, endDay: pick(2) ? opened.endDay : (pick(2) ? '' : addDays(day, 1 + pick(18))) };
  if (mode === 8 && draft.scope === 'onward') return { ...draft, repeat: opened.repeat, weekdays: [...opened.weekdays], endDay: opened.endDay };
  if (mode === 9 && task.repeat !== 'none') return { ...draft, scope: 'onward', repeat: REPEATS[pick(4)]!, weekdays: makeWeekdays(pick, day) };
  return { ...draft, title: `t${step}`, scope: draft.scope };
};

const checkSched = (
  scope: 'day' | 'onward', draft: FormDraft, expanded: boolean,
  targetDay: Task | undefined, later: { day: string; tasks: Task[] }[], label: string,
) => {
  if (scope === 'onward' && draft.repeat === 'none') {
    expect(later.some((d) => d.tasks.length > 0), `${label} extra task after one-off`).toBe(false);
    return;
  }
  if (scope !== 'onward') return;
  const wds = draft.repeat === 'weekly' ? [1, 2, 3, 4, 5, 6, 7].filter((d) => draft.weekdays.includes(d)) : [];
  const target = expanded ? later.find((d) => d.tasks.length > 0)?.tasks[0] : targetDay;
  if (target) expect(target, `${label} sched`).toMatchObject({ repeat: draft.repeat, weekdays: wds, endDay: draft.endDay || null });
};

const checkSaved = async (day: string, task: Task, draft: FormDraft, last: LastSubmittedForm | undefined, beforeRec: string, label: string) => {
  const range = await readRange();
  expect(recordSnap(range, day), `${label} earlier`).toBe(beforeRec);
  const fromDay = range.filter((d) => d.day >= day);
  for (const d of fromDay) expect(d.tasks.length, `${label} dup on ${d.day}`).toBeLessThanOrEqual(1);
  const later = fromDay.filter((d) => d.day > day);
  const scope = task.repeat === 'none' ? 'onward' : draft.scope;
  const expanded = last?.request.method === 'PATCH' && last.request.payload.scope === 'day' && scope === 'onward';
  const expectedText = { title: draft.title.trim(), subject: draft.subject, detail: draft.detail };
  const targetDay = fromDay.find((d) => d.day === day)?.tasks[0] ?? fromDay.find((d) => d.tasks.length > 0)?.tasks[0];
  expect(targetDay, `${label} fields`).toMatchObject(expectedText);
  if (expanded) { const fl = later.find((d) => d.tasks.length > 0)?.tasks[0]; if (fl) expect(fl, `${label} later`).toMatchObject(expectedText); }
  checkSched(scope, draft, expanded, targetDay, later, label);
};

type State = { day: string; task: Task; clientId: string; last?: LastSubmittedForm; feedback: string };

const flakySend = (lose: number) => {
  let calls = 0;
  return async (q: FormRequest) => {
    calls += 1;
    const hit = lose > 0 && calls === 1;
    if (hit && lose === 1) throw new TypeError('drop');
    const res = await app.inject({ method: q.method, url: q.url, payload: q.payload as object });
    if (hit) throw new TypeError('lost');
    if (res.statusCode !== 200) throw new TaskRequestError(res.statusCode, (res.json() as { code?: string }).code);
    return res.json() as { id?: string };
  };
};

const attemptForm = async (st: State, req: FormRequest, lose: number) => {
  try {
    await sendIdempotentForm(flakySend(lose) as never, req, st.clientId, st.last, (x) => { st.last = x; });
    st.feedback = '已保存。';
  } catch (err) {
    st.feedback = err instanceof OnwardAlreadySavedError ? err.message : '没有保存好。请再试一次。';
  }
};

const runSeed = async (seed: number) => {
  const r = rng(seed);
  const pick = (k: number) => Math.floor(r() * k);
  const day = addDays(BASE, pick(7));
  const task = await seedTask(pick, day);
  if (!task) return;
  const beforeRec = recordSnap(await readRange(), day);
  const opened = formFor(day, task);
  let draft = mutateDraft(pick, opened, opened, day, task, 1);
  const st: State = { day, task, clientId: newClientUuid(), feedback: '' };
  for (let a = 0; a < 10; a += 1) {
    const built = buildRequest(draft, day, task, sentFormKeys(st.last));
    if (!built.request) { draft = mutateDraft(pick, draft, opened, day, task, a + 2); continue; }
    await attemptForm(st, built.request, a < 3 ? pick(3) : 0);
    if (st.feedback === '已保存。') { await checkSaved(day, task, draft, st.last, beforeRec, `seed=${seed} try=${a}`); return; }
    draft = mutateDraft(pick, draft, opened, day, task, a + 2);
  }
};

describe('T162 seeded parent form property test', () => {
  it('matches screen fields, avoids duplicates, and preserves earlier records across 2000 seeded histories', { meta: { guards: ['R397.21'] }, timeout: 60_000 }, async () => {
    for (let s = 1; s <= SEEDS; s += 1) await runSeed(s);
  });
});
