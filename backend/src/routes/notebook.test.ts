import { expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { migrate, openDb } from '../store/db';
import { MIGRATIONS } from '../store/migrations';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { listKnowledge } from '../memory/knowledge';
import { localDay } from '../memory/attempts';

const setup = async () => {
  const db = openDb(':memory:');
  const app = await buildServer({ db, config: testConfig({}), brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }) });
  const post = (payload: object, url = '/api/knowledge') => app.inject({ method: 'POST', url, payload });
  const get = async (url = '/api/knowledge') => (await app.inject(url)).json();
  return { get, post, close: async () => { await app.close(); db.close(); } };
};

const record = { subject: 'math', state: 'review', topic: '认识图形', learnedOn: '2024-02-29', pitfalls: '角的数量' };

it('migrates old notes, preserves the local day and stable id on restart', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(MIGRATIONS.slice(0, 3).join('\n'));
  db.exec("CREATE TABLE schema_version(version INTEGER); INSERT INTO schema_version VALUES(3); INSERT INTO knowledge VALUES('math','图形','review','长方形',1000)");
  migrate(db);
  const [first] = listKnowledge(db);
  expect(first).toMatchObject({ topic: '图形', note: '长方形', learnedOn: localDay(new Date(1000)), id: expect.any(Number) });
  db.exec('UPDATE schema_version SET version=2');
  migrate(db);
  expect(listKnowledge(db)).toEqual([first]);
  db.close();
});

it('round trips long lessons, edits by id, rejects collisions and invalid dates', async () => {
  const { get, post, close } = await setup();
  try {
    const data = { ...record, topic: '字'.repeat(5000), note: '🎈一\n二'.repeat(2500), pitfalls: '错'.repeat(5000) };
    const saved = await post(data);
    expect(saved.statusCode).toBe(200);
    expect((await get()).entries[0]).toMatchObject(data);
    const id = saved.json().id;
    expect((await post({ ...record, id })).json()).toMatchObject({ ...record, id });
    expect((await get()).total).toBe(1);
    await post({ ...record, topic: '图形' });
    expect((await post({ ...record, id, topic: '图形' })).statusCode).toBe(409);
    expect((await post({ ...record, learnedOn: '2023-02-29' })).statusCode).toBe(400);
    expect((await post({ ...data, note: data.note + 'a' })).statusCode).toBe(400);
    expect((await post({ ...record, id, state: 'learned', suggested: true })).statusCode).toBe(400);
  } finally { await close(); }
});

it('filters all 45 records before pagination by learning date', async () => {
  const { get, post, close } = await setup();
  try {
    for (let i = 0; i < 45; i++) await post({ ...record, topic: 'Shape ' + i });
    await post({ ...record, topic: 'first', learnedOn: '2025-01-01' });
    expect((await get()).entries[0].topic).toBe('first');
    const page = await get('/api/knowledge?q=shape&subject=math&learnedOn=2024-02-29&state=review&page=3');
    expect(page).toMatchObject({ page: 3, size: 20, total: 45 });
    expect(page.entries).toHaveLength(5);
    expect((await get('/api/knowledge?subject=english')).total).toBe(0);
  } finally { await close(); }
});

const answer = { source: 'practice', subject: 'math', skill: '认识图形', question: '三角形有几个角？', student: '4', correct: '3', right: false };
it('links backfilled topics both ways and keeps suggestions and manual corrections distinct', async () => {
  const { get, post, close } = await setup();
  try {
    await post({ attempts: [answer] }, '/api/attempts');
    const first = (await post(record)).json();
    const second = (await post({ ...record, topic: '三角形' })).json();
    const other = (await post({ ...record, subject: 'english' })).json();
    const [row] = (await get('/api/attempts')).rows;
    expect(row.links).toMatchObject([{ id: first.id }]);
    expect(row.suggestions).toMatchObject([{ id: second.id }]);
    const toggle = (knowledgeId: number, linked: boolean) => post({ attemptId: row.id, knowledgeId, linked }, '/api/knowledge/link');
    expect((await toggle(other.id, true)).statusCode).toBe(400);
    expect((await toggle(second.id, true)).statusCode).toBe(200);
    expect((await get('/api/attempts')).rows[0].links).toHaveLength(2);
    await toggle(first.id, false);
    expect((await get('/api/attempts?knowledgeId=' + first.id)).total).toBe(0);
    await post({ ...record, id: second.id, topic: '数一数角' });
    const entry = (await get('/api/knowledge?id=' + second.id)).entries[0];
    expect(entry.stats).toMatchObject({ total: 1, wrong: 1, recent: [{ question: answer.question }] });
    expect(entry.state).toBe('review');
    expect((await get('/api/attempts')).rows[0].links).toMatchObject([{ id: second.id, topic: '数一数角' }]);
  } finally { await close(); }
});

it('links generated practice to its original entry even with a different skill', async () => {
  const { get, post, close } = await setup();
  try {
    const entry = (await post(record)).json();
    const generated = { ...answer, skill: '知识库综合练习', knowledgeId: entry.id };
    await post({ attempts: [generated, { ...generated, student: '3', right: true }] }, '/api/attempts');
    expect((await get()).entries[0].stats).toMatchObject({ total: 2, wrong: 1 });
    expect((await get('/api/attempts?knowledgeId=' + entry.id + '&result=wrong')).total).toBe(1);
  } finally { await close(); }
});
