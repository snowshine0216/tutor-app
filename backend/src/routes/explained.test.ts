import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, onTestFinished, vi } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { ON } from '../figures/feature';
import { listAttempts } from '../memory/attempts';
import { summarize } from '../memory/summary';
import { buildServer } from '../server';
import { openDb, type Db } from '../store/db';
import { testConfig } from '../test-config';
import { recentUsage } from '../usage/ledger';
import { fakeVoice } from '../voice/fake-provider';
import { summaryForVoice } from '../voice/tools/summary';
import { lesson } from './learning-support';

const STEM = '把 12 个苹果平均给 3 个小朋友，每人分到几个苹果？';
const QUESTION = { ...lesson, sentence: STEM, options: [], answer: 'secret-key', check: 'none' };
const NOTES = { subject: 'chinese', points: [{ text: '两点水', explain: '看左边的两笔。' }], questions: [] };
const attempt = { subject: 'math', question: STEM, source: 'practice', skill: '分一分', student: '5', correct: '4', right: false };

const world = async (replies: unknown[], env: Record<string, string> = {}) => {
  const config = testConfig(env);
  const path = join(config.dataDir, 'tutor.sqlite');
  const db = openDb(path);
  const provider = fakeProvider(replies.map(x => JSON.stringify(x)));
  const brainFor = vi.fn(() => ({ provider, effort: 'off' as const }));
  const voice = vi.fn(() => fakeVoice().provider);
  const start = (db: Db) => buildServer({ config, db, brainFor, pickBrain: brainFor, voice });
  const app = await start(db);
  onTestFinished(async () => { await app.close(); db.close(); rmSync(config.dataDir, { recursive: true, force: true }); });
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
  const read = async (image = 'photo') => (await post('/api/read', { image })).json().id as string;
  const tap = (id: string, n = 1) => post('/api/read/explained', { id, n });
  return { app, db, path, start, post, read, tap, brainFor, voice };
};

const page = (sentences: string[]) => ({ subject: 'math', questions: sentences.map(sentence => ({ ...QUESTION, sentence })) });
const tapCount = async (w: Awaited<ReturnType<typeof world>>, id: string, n = 1) => {
  const result = await w.tap(id, n);
  expect(result.statusCode).toBe(200);
  expect(result.json().saved).toBe(true);
  return result.json().count as number;
};

it('counts repeated and parallel explain requests once per question and reading', { meta: { guards: ['R363.1'] } }, async () => {
  const sheet = page([STEM, STEM.replace('12', '18')]);
  const w = await world([sheet, sheet]);
  const first = await w.read();
  const second = await w.read();
  expect(await Promise.all([tapCount(w, first), tapCount(w, first)])).toEqual([1, 1]);
  expect(await tapCount(w, first, 2)).toBe(1);
  expect(await tapCount(w, second)).toBe(2);
  expect(await tapCount(w, first)).toBe(2);
  expect((await w.app.inject('/api/explained')).json().total).toBe(2);
});

const learner = (db: Db) => summaryForVoice(summarize(listAttempts(db, ON), new Date()));
const attemptStats = (db: Db) => db.prepare('SELECT * FROM attempt_stats').all();

it('keeps attempts, accuracy, skills and the voice learner text apart from explanations', { meta: { guards: ['R363.2'] } }, async () => {
  const w = await world([page([STEM])]);
  await w.post('/api/attempts', { attempts: [attempt] });
  w.db.exec('INSERT INTO attempt_stats SELECT id, 3 FROM attempts');
  const before = [listAttempts(w.db, ON), attemptStats(w.db), learner(w.db), (await w.app.inject('/api/summary')).json()];
  expect(await tapCount(w, await w.read())).toBe(1);
  expect([listAttempts(w.db, ON), attemptStats(w.db), learner(w.db), (await w.app.inject('/api/summary')).json()]).toEqual(before);
});

it('shares an explain count with reworded questions and separates different numbers', { meta: { guards: ['R363.3'] } }, async () => {
  const w = await world([page([STEM]), page([STEM.replace('几个', '多少个')]), page([STEM.replace('12', '18')])]);
  expect(await tapCount(w, await w.read())).toBe(1);
  expect(await tapCount(w, await w.read())).toBe(2);
  expect(await tapCount(w, await w.read())).toBe(1);
});

it('uses the reading photo and occurrence to distinguish figures with identical text', { meta: { guards: ['R363.4'] } }, async () => {
  const sheet = { subject: 'math', questions: [{ ...QUESTION, sentence: '数一数，有几个正方体？', figure: { kind: 'unplaced' } }] };
  const w = await world([sheet, sheet, sheet], { FIGURES_ENABLED: '1' });
  expect(await tapCount(w, await w.read('AAAA'))).toBe(1);
  expect(await tapCount(w, await w.read('AAAA'))).toBe(2);
  expect(await tapCount(w, await w.read('BBBB'))).toBe(1);
});

const errorAt = async (w: Awaited<ReturnType<typeof world>>, id: string, n: number, status: number, code: string) => {
  const result = await w.tap(id, n);
  expect(result.statusCode).toBe(status);
  expect(result.json().code).toBe(code);
};

it('rejects expired readings, absent questions and notes-only pages like review', { meta: { guards: ['R363.5'] } }, async () => {
  const w = await world([page([STEM]), NOTES]);
  await errorAt(w, 'unknown', 1, 404, 'expired');
  await errorAt(w, await w.read(), 2, 404, 'expired');
  await errorAt(w, await w.read(), 1, 422, 'no_questions');
  await errorAt(w, 'unknown', 0, 400, 'bad_request');
});

it('saves only server-owned question text with follow-up on or off and calls no provider', { meta: { guards: ['R363.6'] } }, async () => {
  for (const enabled of ['1', '0']) {
    const w = await world([page([STEM])], { TUTOR_FOLLOWUP_ENABLED: enabled });
    const id = await w.read();
    const usage = recentUsage(w.db, 20);
    w.brainFor.mockClear();
    const res = await w.post('/api/read/explained', { id, n: 1, question: 'forged' });
    expect(res.json()).toEqual({ saved: true, count: 1 });
    const rows = (await w.app.inject('/api/explained')).json().rows;
    expect(rows).toEqual([expect.objectContaining({ question: STEM, subject: 'math' })]);
    expect(JSON.stringify(w.db.prepare('SELECT * FROM explained_questions').all())).not.toMatch(/secret-key|forged/);
    expect(w.brainFor).not.toHaveBeenCalled();
    expect(w.voice).not.toHaveBeenCalled();
    expect(recentUsage(w.db, 20)).toEqual(usage);
  }
});

it('rejects the old reading after restart and counts a new recognition once', { meta: { guards: ['R363.7'] } }, async () => {
  const w = await world([page([STEM]), page([STEM])]);
  const id = await w.read();
  expect(await tapCount(w, id)).toBe(1);
  await w.app.close();
  const reopened = openDb(w.path);
  const app = await w.start(reopened);
  try {
    const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
    expect((await post('/api/read/explained', { id, n: 1 })).statusCode).toBe(404);
    expect((await app.inject('/api/explained')).json().rows[0].count).toBe(1);
    const next = (await post('/api/read', { image: 'photo' })).json().id;
    expect((await post('/api/read/explained', { id: next, n: 1 })).json().count).toBe(2);
  } finally { await app.close(); reopened.close(); }
});

it('adds and removes the history tag at read time while either record can be deleted independently', { meta: { guards: ['R363.8'] } }, async () => {
  const w = await world([page([STEM])]);
  const rows = async (url: string) => (await w.app.inject(url)).json().rows;
  expect(await tapCount(w, await w.read())).toBe(1);
  await w.post('/api/attempts', { attempts: [{ ...attempt, question: STEM.replace('几个', '多少个') }] });
  const [row] = await rows('/api/attempts');
  expect(row.explainedCount).toBe(1);
  expect((await w.post('/api/attempts/delete', { ids: [row.id] })).statusCode).toBe(200);
  const [saved] = await rows('/api/explained');
  expect(saved.count).toBe(1);
  await w.post('/api/attempts', { attempts: [attempt] });
  expect((await rows('/api/attempts'))[0].explainedCount).toBe(1);
  expect((await w.app.inject({ method: 'DELETE', url: '/api/explained/' + saved.id })).statusCode).toBe(200);
  expect((await rows('/api/attempts'))[0].explainedCount).toBeUndefined();
});

it('a deleted explanation stays deleted for old taps and a stale delete cannot remove a new record', { meta: { guards: ['R363.17'] } }, async () => {
  const sheet = page([STEM]);
  const w = await world([sheet, sheet]);
  const rows = async () => (await w.app.inject('/api/explained')).json().rows;
  const first = await w.read();
  expect(await tapCount(w, first)).toBe(1);
  const [saved] = await rows();
  const removeOld = () => w.app.inject({ method: 'DELETE', url: '/api/explained/' + saved.id });
  expect((await removeOld()).statusCode).toBe(200);
  expect(await tapCount(w, first)).toBe(0);
  expect(await rows()).toEqual([]);
  expect(await tapCount(w, await w.read())).toBe(1);
  expect(await tapCount(w, first)).toBe(0);
  expect((await removeOld()).statusCode).toBe(404);
  expect(await rows()).toEqual([expect.objectContaining({ question: STEM, count: 1 })]);
});

const dayAt = (day: number) => new Date(2026, 11, day, 12).getTime();

it('filters explained questions by subject and last day before paging newest first', { meta: { guards: ['R363.15'] } }, async () => {
  const w = await world([]);
  const insert = w.db.prepare('INSERT INTO explained_questions (subject,question,first_at,last_at,count) VALUES (?,?,?,?,1)');
  Array.from({ length: 23 }, (_, i) => dayAt(i + 1)).forEach((at, i) => insert.run('math', 'Question ' + (i + 1), at, at));
  insert.run('english', 'An English question', dayAt(23), dayAt(24));
  const base = '/api/explained?subject=math&from=2026-12-02&to=2026-12-22';
  const first = (await w.app.inject(base + '&size=1&result=wrong')).json();
  expect(first).toMatchObject({ total: 21, size: 20, page: 1 });
  expect(first.rows.map((r: { question: string }) => r.question)).toEqual(Array.from({ length: 20 }, (_, i) => 'Question ' + (22 - i)));
  expect((await w.app.inject(base + '&page=2')).json()).toMatchObject({
    total: 21, size: 20, page: 2, rows: [{ question: 'Question 2', subject: 'math', day: '2026-12-02' }],
  });
  const english = (await w.app.inject('/api/explained?subject=english&from=2026-12-24')).json();
  expect(english.rows).toEqual([expect.objectContaining({ question: 'An English question', day: '2026-12-24' })]);
});
