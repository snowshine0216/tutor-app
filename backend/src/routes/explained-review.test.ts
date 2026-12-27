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
