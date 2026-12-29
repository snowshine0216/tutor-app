import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, onTestFinished, vi } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { buildServer } from '../server';
import { openDb, type Db } from '../store/db';
import { testConfig } from '../test-config';
import { fakeVoice } from '../voice/fake-provider';
import { lesson } from './learning-support';

const STEM = '把 12 个苹果平均给 3 个小朋友，每人分到几个苹果？';
const QUESTION = { ...lesson, sentence: STEM, options: [], answer: 'secret-key', check: 'none' };
const page = (subject: string, sentence = STEM) => ({ subject, questions: [{ ...QUESTION, sentence }] });

const world = async (replies: unknown[], env: Record<string, string> = {}) => {
  const config = testConfig(env);
  const path = join(config.dataDir, 'tutor.sqlite');
  const db = openDb(path);
  const provider = fakeProvider(replies.map(x => JSON.stringify(x)));
  const brainFor = vi.fn(() => ({ provider, effort: 'off' as const }));
  const voice = vi.fn(() => fakeVoice().provider);
  const start = (target: Db) => buildServer({ config, db: target, brainFor, pickBrain: brainFor, voice });
  const app = await start(db);
  onTestFinished(async () => { await app.close(); db.close(); rmSync(config.dataDir, { recursive: true, force: true }); });
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
  const read = async (image = 'photo') => (await post('/api/read', { image })).json().id as string;
  const tap = (id: string, n = 1) => post('/api/read/explained', { id, n });
  const rows = async (url: string) => (await app.inject(url)).json().rows;
  return { app, db, post, read, tap, rows };
};

const tapCount = async (w: Awaited<ReturnType<typeof world>>, id: string, n = 1) => {
  const result = await w.tap(id, n);
  expect(result.statusCode).toBe(200);
  expect(result.json().saved).toBe(true);
  return result.json().count as number;
};

const deleteFirstOfTwoPositions = async () => {
  const single = page('math');
  const w = await world([{ ...single, questions: [QUESTION, QUESTION, { ...QUESTION, sentence: STEM.replace('12', '18') }] }, single]);
  const first = await w.read();
  expect(await tapCount(w, first)).toBe(1);
  const [{ id }] = await w.rows('/api/explained');
  expect((await w.app.inject({ method: 'DELETE', url: '/api/explained/' + id })).statusCode).toBe(200);
  expect(await w.rows('/api/explained')).toEqual([]);
  return { w, first };
};

it('does not restore a deleted explanation from a late tap at an equivalent position', { meta: { guards: ['R363.28'] } }, async () => {
  const { w, first } = await deleteFirstOfTwoPositions();
  expect(await tapCount(w, first, 2)).toBe(0);
  expect(await w.rows('/api/explained')).toEqual([]);
  expect(await tapCount(w, first, 3)).toBe(1);
});

it('does not add a late tap at an equivalent position to a replacement explanation', { meta: { guards: ['R363.29'] } }, async () => {
  const { w, first } = await deleteFirstOfTwoPositions();
  expect(await tapCount(w, await w.read())).toBe(1);
  expect(await tapCount(w, first, 2)).toBe(0);
  expect(await w.rows('/api/explained')).toEqual([expect.objectContaining({ question: STEM, count: 1 })]);
});

const compareExplanations = async (a: string, b: string) => {
  const w = await world([page('math', a), page('math', b)]);
  expect(await tapCount(w, await w.read())).toBe(1);
  const attempt = { subject: 'math', source: 'practice', skill: '数量', question: b, student: '5', correct: '4', right: false };
  expect((await w.post('/api/attempts', { attempts: [attempt] })).statusCode).toBe(200);
  const [{ explainedCount }] = await w.rows('/api/attempts');
  const count = await tapCount(w, await w.read());
  return { explainedCount, count, total: (await w.rows('/api/explained')).length };
};

it('separates bracketed and written quantities in counts and history tags', { meta: { guards: ['R363.30'] } }, async () => {
  const pairs = [
    ['小明买了苹果（每个3元），买了4个，一共要多少钱？', '3元', '5元'],
    ['小明买了十二个苹果，又买了三个，一共有多少个苹果？', '十二', '十八'],
    ['How many apples are left if you eat two of the twelve apples?', 'twelve', 'twenty'],
  ];
  for (const [before, from, to] of pairs) {
    expect.soft(await compareExplanations(before, before.replace(from, to)), before).toEqual({ explainedCount: undefined, count: 1, total: 2 });
  }
});

it('shares counts and history tags for equivalent signs in short arithmetic', { meta: { guards: ['R363.31'] } }, async () => {
  const pairs = [['12-5=□', '12−5＝□'], ['2*3=□', '2×3﹦□'], ['□=2×3', '□＝2✕3']];
  for (const [a, b] of pairs) {
    expect.soft(await compareExplanations(a, b), a + ' / ' + b).toEqual({ explainedCount: 1, count: 2, total: 1 });
  }
});

it('keeps the history tag after editing question or subject and never tags another subject', { meta: { guards: ['R363.18'] } }, async () => {
  const w = await world([page('math')]);
  expect(await tapCount(w, await w.read())).toBe(1);
  const base = { source: 'practice', skill: '分一分', question: STEM, student: '5', correct: '4', right: false, err: 'wrong' };
  await w.post('/api/attempts', { attempts: [{ ...base, subject: 'math' }, { ...base, subject: 'english' }] });
  const initial = await w.rows('/api/attempts');
  const mathRow = initial.find((r: { subject: string }) => r.subject === 'math');
  const englishRow = initial.find((r: { subject: string }) => r.subject === 'english');
  expect(mathRow.explainedCount).toBe(1);
  expect(englishRow.explainedCount).toBeUndefined();
  const patch = await w.app.inject({
    method: 'PATCH', url: '/api/attempts/' + mathRow.id,
    payload: { subject: 'chinese', skill: '分一分', question: '已经改过的题干', student: '5', correct: '4', right: false, err: 'wrong', day: mathRow.day },
  });
  expect(patch.statusCode).toBe(200);
  const after = await w.rows('/api/attempts');
  expect(after.find((r: { id: string }) => r.id === mathRow.id).explainedCount).toBe(1);
  expect(after.find((r: { id: string }) => r.id === englishRow.id).explainedCount).toBeUndefined();
});

it('keeps 语文 and English explain counts apart when one character or word differs', { meta: { guards: ['R363.38'] } }, async () => {
  const w = await world([
    page('chinese', '林的部首是什么'), page('chinese', '明的部首是什么'),
    page('chinese', '（第3题）林的部首是什么？'),
    page('english', 'He ___ a cup.'), page('english', 'She ___ a cup.'),
    page('english', 'he ____ a cup.'),
  ]);
  expect(await tapCount(w, await w.read('lin'))).toBe(1);
  expect(await tapCount(w, await w.read('ming'))).toBe(1);
  expect(await tapCount(w, await w.read('lin-note'))).toBe(2);
  expect(await tapCount(w, await w.read('he'))).toBe(1);
  expect(await tapCount(w, await w.read('she'))).toBe(1);
  expect(await tapCount(w, await w.read('he-case'))).toBe(2);
  expect((await w.rows('/api/explained')).map((r: { question: string; count: number }) => [r.question, r.count]).sort())
    .toEqual([['He ___ a cup.', 2], ['She ___ a cup.', 1], ['明的部首是什么', 1], ['林的部首是什么', 2]].sort());
});

it('keeps explanation counts separate for identical text in different subjects', { meta: { guards: ['R363.19'] } }, async () => {
  const w = await world([page('math'), page('english')]);
  expect(await tapCount(w, await w.read('photo-math'))).toBe(1);
  expect(await tapCount(w, await w.read('photo-english'))).toBe(1);
  const saved = await w.rows('/api/explained');
  expect(saved).toHaveLength(2);
  expect(saved.map((r: { subject: string; count: number }) => [r.subject, r.count]).sort()).toEqual([['english', 1], ['math', 1]]);
});

it('rejects non-decimal and invalid ids on DELETE /api/explained/:id', { meta: { guards: ['R363.21'] } }, async () => {
  const w = await world([page('math')]);
  expect(await tapCount(w, await w.read())).toBe(1);
  const [{ id }] = await w.rows('/api/explained');
  const bad = ['0x' + id.toString(16), '1e0', '1.0', '0', '-1', 'abc', '0' + id, `${id}%20`, '0b1', '0o1'];
  for (const raw of bad) {
    const res = await w.app.inject({ method: 'DELETE', url: '/api/explained/' + raw });
    expect(res.statusCode, raw).toBe(400);
    expect(res.json().code, raw).toBe('bad_request');
  }
  expect(await w.rows('/api/explained')).toEqual([expect.objectContaining({ id, count: 1 })]);
});

// A known limit, written in section 2 of the spec: without figures nothing says that these are two pictures.
it('counts one stem on two photos as one question while figures are off, as for mistakes', async () => {
  const stem = '数一数，有几个正方体？';
  const { read, tap, rows } = await world([page('math', stem), page('math', stem)]);
  await tap(await read('photo A'));
  expect((await tap(await read('photo B'))).json()).toEqual({ saved: true, count: 2 });
  expect(await rows('/api/explained')).toMatchObject([{ question: stem, count: 2 }]);
});
