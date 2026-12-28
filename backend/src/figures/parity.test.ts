import { join } from 'node:path';
import { OFF } from './feature';
import { listAttempts } from '../memory/attempts';
import { expect, expectTypeOf, it } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { readingFor } from '../routes/voice';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { ATTEMPT, count, history, openWorld, postAttempts, stageRef, type World } from './test-harness';
import { png } from './test-images';

const lesson = JSON.stringify({ subject: 'math', questions: [{ sentence: ATTEMPT.question, options: ['2', '4'],
  kind: 'choose', answer: '4', keywords: [], meaning: '数一数', prompt: '几个？' }] });

const restart = async (on: boolean): Promise<World> => {
  const w = await openWorld(testConfig({ TUTOR_FOLLOWUP_ENABLED: '1', FIGURES_ENABLED: on ? '1' : '0' }));
  for (const occ of [1, 2]) {
    const scope = 'sheet' + occ;
    const ref = on ? await stageRef(w, { scope, occ }, png(occ)) : 'ignored';
    const result = await postAttempts(w, [{ ...ATTEMPT, worksheetId: scope, figure: { ref, occ } }]);
    expect(result.statusCode).toBe(200);
  }
  expect(count(w, 'attempt_figures')).toBe(on ? 2 : 0);
  await w.close();
  const config = { ...w.config, figuresEnabled: false };
  const db = openDb(join(config.dataDir, 'tutor.db'));
  const provider = fakeProvider([lesson, JSON.stringify({ reply: '一起数一数？' })]);
  const app = await buildServer({ db, config, brainFor: () => ({ provider, effort: 'off' }), pickBrain: () => ({ missing: 'X' }) });
  return { db, config, app, close: async () => { await app.close(); db.close(); } };
};

const snapshot = async (w: World) => Promise.all(['/api/summary', '/api/attempts', '/api/attempts?result=wrong']
  .map(async url => {
    const response = await w.app.inject(url);
    expect(response.statusCode).toBe(200);
    return response.json();
  }));
const normalize = (value: unknown) => JSON.parse(JSON.stringify(value, (k, v) => ['id', 'ts', 'worksheetId'].includes(k) ? undefined : v));

const replay = async (on: boolean) => {
  const w = await restart(on);
  const post = async (url: string, payload: object) => {
    const res = await w.app.inject({ method: 'POST', url, payload });
    expect(res.statusCode, res.body).toBe(200);
    return res.json();
  };
  try {
    const before = await snapshot(w);
    const read = await post('/api/read', { image: 'photo' });
    const body = { id: read.id, n: 1, figure: null };
    const review = await post('/api/read/review', body);
    const ask = await post('/api/read/ask', { ...body, question: '帮帮我' });
    const refreshed = await snapshot(w);
    const deleted = await post('/api/attempts/delete', { ids: [(await history(w)).rows[0].id] });
    return normalize({ before, read, review, ask, refreshed, deleted, after: await snapshot(w) });
  } finally { await w.close(); }
};

it('restart off masks figure identity', { meta: { guards: ['R215.1'] } }, async () => {
  const w = await restart(true);
  try { expect((await history(w)).rows.length).toBe(1); } finally { await w.close(); }
  const control = await replay(false);
  expect(control.review.mistake).toMatchObject({ updated: true, failCount: 2 });
  for (const result of [control.read, control.review, control.ask]) expect(result.features).toEqual({ figures: false });
  expect(control.after[1].rows).toEqual([]);
  expect(await replay(true)).toEqual(control);
});

it('expired reading ignores null figure', { meta: { guards: ['R217.1'] } }, async () => {
  const w = await restart(true);
  try {
    for (const url of ['/api/read/ask', '/api/read/review']) {
      const payload = { id: 'expired', n: 1, question: '帮帮我', figure: null };
      const r = await w.app.inject({ method: 'POST', url, payload });
      expect(r.statusCode).toBe(404);
      expect(r.json()).toEqual({ code: 'expired' });
    }
  } finally { await w.close(); }
});

it('voice excludes private lesson fields', { meta: { guards: ['R216.1'] } }, () => {
  const keyword = { word: 'cat', meaning: '猫', hidden: 'PRIVATE_KEY' };
  const q = { n: 1, sentence: 'cat', options: [], keywords: [keyword], hidden: 'PRIVATE_QUESTION' };
  const page = { lesson: { id: 'l', subject: 'english', questions: [q], source: 'PRIVATE_SOURCE' }, turns: [] };
  const text = readingFor(page as never);
  expect(text.includes('PRIVATE')).toBe(false);
  expect(text).toContain('cat');
});

it('off loader requires a feature and reads without figure tables', () => {
  const db = openDb(':memory:');
  try {
    expectTypeOf<[typeof db]>().not.toMatchTypeOf<Parameters<typeof listAttempts>>();
    db.exec('DROP TABLE attempt_figure_sources; DROP TABLE attempt_figures');
    expect(listAttempts(db, OFF)).toEqual([]);
  } finally { db.close(); }
});
