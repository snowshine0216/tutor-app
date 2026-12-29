import { judgingPage, judgingText } from './reading-judging-fixture';
import { setup as readingSetup, done } from './learning-support';
import { lesson } from '../memory/reading-fixture';
import { expect, it } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { saveAttempts, toAttempt } from '../memory/attempts';

const base = { source: 'homework' as const, subject: 'math' as const, skill: '加法', question: '8 + 5 =', student: '12', correct: '13', right: false, err: 'careless' };
const setup = async () => {
  const db = openDb(':memory:');
  const app = await buildServer({ db, config: testConfig({ TUTOR_FOLLOWUP_ENABLED: '1' }), brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }) });
  saveAttempts(db, [toAttempt(base, new Date('2026-12-10'), 'old'), toAttempt(base, new Date('2026-12-11'), 'new')]);
  return { db, app };
};

it('edits one answer, preserves the date and recomputes accuracy with calculator safeguards', { meta: { guards: ['R47.1'] } }, async () => {
  const { app, db } = await setup();
  const edit = { ...base, student: '13', right: true, day: '2026-11-01' };
  const res = await app.inject({ method: 'PATCH', url: '/api/attempts/new', payload: edit });
  expect(res.statusCode).toBe(200);
  expect((await app.inject('/api/summary')).json()).toMatchObject({ total: 1, accuracy: 1 });
  expect((await app.inject('/api/attempts')).json().rows[0]).toMatchObject({ day: '2026-11-01', right: true, err: '' });
  expect((await app.inject({ method: 'PATCH', url: '/api/attempts/new', payload: { ...edit, correct: '15' } })).statusCode).toBe(400);
  expect((await app.inject({ method: 'PATCH', url: '/api/attempts/new', payload: { ...edit, day: '2026-02-30' } })).statusCode).toBe(400);
  await app.close(); db.close();
});

it('bulk deletion removes hidden older duplicates so deleted homework never reappears', async () => {
  const { app, db } = await setup();
  const res = await app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: ['new'] } });
  expect(res.statusCode).toBe(200);
  expect((await app.inject('/api/attempts')).json().total).toBe(0);
  expect(db.prepare('SELECT count(*) AS n FROM attempts WHERE id NOT IN (SELECT id FROM deleted_attempts)').get()).toMatchObject({ n: 1 });
  expect((await app.inject('/api/summary')).json().total).toBe(0);
  expect((await app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: [] } })).statusCode).toBe(400);
  expect((await app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: ['missing'] } })).statusCode).toBe(404);
  await app.close(); db.close();
});

it('renaming duplicated homework preserves its identity without resurfacing the old answer', async () => {
  const { app, db } = await setup();
  const res = await app.inject({ method: 'PATCH', url: '/api/attempts/new', payload: { ...base, question: '9 + 4 =', student: '13', right: true, day: '2026-12-11' } });
  expect(res.statusCode).toBe(200);
  expect((await app.inject('/api/attempts')).json()).toMatchObject({ total: 1, rows: [{ id: 'new', question: '9 + 4 =' }] });
  await app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: ['new'] } });
  expect((await app.inject('/api/attempts')).json().total).toBe(0);
  expect(db.prepare('SELECT count(*) AS n FROM attempts').get()).toMatchObject({ n: 2 });
  await app.close(); db.close();
});

it('rechecks comparisons on edited answers and rejects partial bulk deletions', async () => {
  const { app, db } = await setup();
  try {
    const patch = (correct: string) => app.inject({ method: 'PATCH', url: '/api/attempts/new', payload:
      { ...base, day: '2026-11-30', question: '9 ○ 6+4', student: '<', correct, right: true } });
    expect((await patch('>')).statusCode).toBe(400);
    expect((await patch('<')).statusCode).toBe(200);
    const remove = (ids: string[]) => app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids } });
    expect((await remove(['new', 'missing'])).statusCode).toBe(404);
    expect((await app.inject('/api/attempts')).json().total).toBe(1);
    expect((await remove(['new'])).json()).toEqual({ deleted: 1 });
    expect((await patch('<')).statusCode).toBe(404);
  } finally { await app.close(); db.close(); }
});

it('parent edits set and clear manual provenance and new reviews start marked', async () => {
  const { app, db } = await setup();
  try {
    const review = { ...base, err: 'review', day: '2026-12-11' };
    const patch = (err: string) => app.inject({ method: 'PATCH', url: '/api/attempts/new', payload: { ...review, err } });
    const marked = () => db.prepare('SELECT attempt_id FROM attempt_reviews').all();
    expect((await patch('review')).statusCode).toBe(200);
    expect(marked()).toEqual([{ attempt_id: 'new' }]);
    expect((await patch('wrong')).statusCode).toBe(200);
    expect(marked()).toEqual([]);
    expect((await app.inject({ method: 'POST', url: '/api/attempts', payload: { attempts: [review] } })).statusCode).toBe(200);
    expect(marked()).toEqual(db.prepare("SELECT id AS attempt_id FROM attempts WHERE err='review'").all());
    expect(marked()).toHaveLength(1);
  } finally { await app.close(); db.close(); }
});

it('keeps the parent classification after review and a wrong answer in a new lesson', { meta: { guards: ['R226.1'] } }, async () => {
  const replies = [JSON.stringify(lesson), '{"reply":"Try again?"}'];
  const { app, db, post, provider } = await readingSetup([...replies, ...replies]);
  try {
    const read = async () => (await post('/api/read', { image: 'photo' })).json().id;
    const wrong = async (id: string) => (await judgingText(
      { provider, effort: 'off', now: () => new Date(), record() {} }, db, '', judgingPage(lesson, id), 1, 'uncle')).mistake;
    const rows = async () => (await app.inject('/api/attempts')).json().rows;
    const id = await read();
    expect(await wrong(id)).toMatchObject({ status: 'wrong' });
    expect((await post('/api/read/review', { id, n: 1 })).json().mistake.status).toBe('review');
    const [row] = await rows();
    const patch = await app.inject({ method: 'PATCH', url: '/api/attempts/' + row.id, payload: { ...row, err: '审题' } });
    expect(patch.statusCode).toBe(200);
    expect(db.prepare('SELECT * FROM attempt_reviews').all()).toEqual([]);
    expect(await wrong(await read())).toMatchObject({ status: 'wrong', updated: true, failCount: 2 });
    expect((await rows())[0].err).toBe('审题');
  } finally { await done(app, db); }
});
