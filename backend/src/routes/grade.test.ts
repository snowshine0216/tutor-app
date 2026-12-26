import { describe, it, expect } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { fakeProvider } from '../brain/fake';
import { recentUsage } from '../usage/ledger';

const goodReply = JSON.stringify({ subject: 'math', title: '加法', items: [
  { n: 1, question: '8 + 5 =', student_answer: '12', correct_answer: '13', is_correct: false, check: { kind: 'arith', expr: '8+5' } },
] });

const setup = (provider: ReturnType<typeof fakeProvider> | null, env: Record<string, string> = {}) => {
  const db = openDb(':memory:');
  const app = buildServer({ config: testConfig(env), db, brainFor: () => (provider ? { provider, effort: 'off' } : { missing: 'DEEPSEEK_API_KEY' }), pickBrain: () => ({ missing: 'X' }) });
  return { db, app };
};

describe('POST /api/grade', () => {
  it('returns verified items and logs usage', async () => {
    const { db, app } = setup(fakeProvider([goodReply]));
    const res = await (await app).inject({ method: 'POST', url: '/api/grade', payload: { image: 'AAA', mime: 'image/jpeg', subject: 'auto' } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ subject: 'math', items: [{ is_correct: false, correct_answer: '13', verified: true }] });
    expect(recentUsage(db, 5)).toHaveLength(1);
  });
  it('the same photo gets the same worksheet id (so a re-check replaces it in 学习情况), another photo a new one', async () => {
    const { app } = setup(fakeProvider([goodReply]));
    const ids = await Promise.all(['AAA', 'AAA', 'BBB'].map(async (image) =>
      (await (await app).inject({ method: 'POST', url: '/api/grade', payload: { image, mime: 'image/jpeg' } })).json().worksheetId));
    expect(ids[0]).toBe(ids[1]);
    expect(ids[2]).not.toBe(ids[0]);
    expect(ids[0]).toMatch(/^[a-f0-9]{16}$/);
  });
  // T107 review #3/#6: the server stamps each item with an occurrence id and records the sheet's occurrence list, so a crop
  // can be staged and an attempt bound only to what the server itself read (two sections may both print question 1).
  it('stamps every item with an occurrence id and records the worksheet occurrences it can later be held to', { meta: { guards: ['R192.6'] } }, async () => {
    const twoOnes = JSON.stringify({ subject: 'math', title: '加法', items: [
      { n: 1, question: '8 + 5 =', student_answer: '13', correct_answer: '13', is_correct: true, check: { kind: 'arith', expr: '8+5' } },
      { n: 1, question: '3 + 4 =', student_answer: '7', correct_answer: '7', is_correct: true, check: { kind: 'arith', expr: '3+4' } },
    ] });
    const { db, app } = setup(fakeProvider([twoOnes]), { FIGURES_ENABLED: '1' });
    const res = (await (await app).inject({ method: 'POST', url: '/api/grade', payload: { image: 'AAA', mime: 'image/jpeg' } })).json();
    expect(res.items.map((it: { occ: number }) => it.occ)).toEqual([0, 1]);
    const rows = db.prepare('SELECT occ, n, qkey FROM figure_occurrences WHERE scope=? ORDER BY occ').all(res.worksheetId);
    expect(rows).toEqual([{ occ: 0, n: 1, qkey: '8+5=' }, { occ: 1, n: 1, qkey: '3+4=' }]);
  });
  it('400 when the image is missing', async () => {
    const { app } = setup(fakeProvider([goodReply]));
    const res = await (await app).inject({ method: 'POST', url: '/api/grade', payload: { subject: 'auto' } });
    expect(res.statusCode).toBe(400);
  });
  it('503 naming the env variable when the model has no key', async () => {
    const { app } = setup(null);
    const res = await (await app).inject({ method: 'POST', url: '/api/grade', payload: { image: 'AAA', mime: 'image/jpeg' } });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ code: 'provider_unavailable', missing: 'DEEPSEEK_API_KEY' });
  });
  it('502 with a friendly code when the reply cannot be parsed', async () => {
    const { app } = setup(fakeProvider(['x', 'y']));
    const res = await (await app).inject({ method: 'POST', url: '/api/grade', payload: { image: 'AAA', mime: 'image/jpeg' } });
    expect(res.statusCode).toBe(502);
    expect(res.json()).toMatchObject({ code: 'bad_reply' });
  });
});

describe('POST /api/regrade', () => {
  it('G1b (R64): accepts each item\'s position, part and options and returns the position with every result', { meta: { guards: ['R64.4'] } }, async () => {
    const { app } = setup(fakeProvider(['{"items":[{"n":2,"is_correct":true,"correct_answer":"shū","error_type":"none"}]}']));
    const items = [{ i: 7, n: 2, part: '叔叔', question: '读生字选一选：叔叔', answer: 'shū', correct_answer: 'shū', options: ['sū', 'shū'] }];
    const res = await (await app).inject({ method: 'POST', url: '/api/regrade', payload: { worksheetId: 'w1', items } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ items: [{ i: 7, n: 2, is_correct: true, correct_answer: 'shū', error_type: '' }] });
  });
});
