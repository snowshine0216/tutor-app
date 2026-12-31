import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { DEFAULT_KNOWLEDGE_TERM, KNOWLEDGE_GRADES, KNOWLEDGE_TERMS, matchingKnowledgeTerms, type KnowledgeTerm } from '@tutor/shared';
import { migrate, openDb } from '../store/db';
import { MIGRATIONS } from '../store/migrations';
import { listKnowledge, saveKnowledge } from '../memory/knowledge';
import { buildServer } from '../server';
import { testConfig } from '../test-config';

const base = { subject: 'math', state: 'review', learnedOn: '2026-12-01', pitfalls: '易错' } as const;

const setup = async () => {
  const db = openDb(':memory:');
  const app = await buildServer({ db, config: testConfig({}), brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }) });
  const post = (payload: object) => app.inject({ method: 'POST', url: '/api/knowledge', payload });
  const get = (url = '/api/knowledge') => app.inject({ method: 'GET', url });
  return { db, get, post, close: async () => { await app.close(); db.close(); } };
};
type Client = Awaited<ReturnType<typeof setup>>;

const createPreT173Db = () => {
  const db = new DatabaseSync(':memory:');
  db.exec(MIGRATIONS.join('\n'));
  db.exec(`CREATE TABLE schema_version(version INTEGER); INSERT INTO schema_version VALUES(${MIGRATIONS.length});`);
  db.exec("INSERT INTO knowledge VALUES('math','旧知识点','review','旧方法',1000)");
  return db;
};

const checkBackfillAndRollback = (db: DatabaseSync) => {
  migrate(db);
  expect(listKnowledge(db)[0]).toMatchObject({ topic: '旧知识点', term: DEFAULT_KNOWLEDGE_TERM });
  const idx = db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='knowledge_details_term'").get();
  expect(idx).toEqual({ name: 'knowledge_details_term' });
  db.exec("INSERT INTO knowledge VALUES('english','触发器词','learned','hello',2000)");
  expect(listKnowledge(db).find(k => k.topic === '触发器词')?.term).toBe(DEFAULT_KNOWLEDGE_TERM);
  saveKnowledge(db, { ...base, topic: '二年级知识点', note: '', term: '二年级 下半学期' }, false, 3000);
  db.exec(`UPDATE schema_version SET version=${MIGRATIONS.length - 1}`);
  migrate(db);
  const rows = listKnowledge(db);
  expect(rows.find(k => k.topic === '旧知识点')?.term).toBe(DEFAULT_KNOWLEDGE_TERM);
  expect(rows.find(k => k.topic === '触发器词')?.term).toBe(DEFAULT_KNOWLEDGE_TERM);
  expect(rows.find(k => k.topic === '二年级知识点')?.term).toBe('二年级 下半学期');
};

const checkValidSaves = async ({ post }: Client) => {
  const def = await post({ ...base, topic: '默认条目' });
  expect([def.statusCode, def.json().term]).toEqual([200, DEFAULT_KNOWLEDGE_TERM]);
  const whole = await post({ ...base, topic: '整年级条目', term: '一年级' });
  expect([whole.statusCode, whole.json().term]).toEqual([200, '一年级']);
  const sem = await post({ ...base, topic: '二下条目', term: '二年级 下半学期' });
  expect([sem.statusCode, sem.json().term]).toEqual([200, '二年级 下半学期']);
  const keptEdit = await post({ ...base, id: sem.json().id, topic: '二下条目-改' });
  expect([keptEdit.statusCode, keptEdit.json().term]).toEqual([200, '二年级 下半学期']);
  const keptUpsert = await post({ ...base, topic: '二下条目-改', state: 'learned' });
  expect([keptUpsert.statusCode, keptUpsert.json().term]).toEqual([200, '二年级 下半学期']);
  const keptSuggested = await post({ ...base, topic: '二下条目-改', term: '六年级 上半学期', suggested: true });
  expect([keptSuggested.statusCode, keptSuggested.json().term]).toEqual([200, '二年级 下半学期']);
  const newSuggested = await post({ ...base, topic: '建议新词', suggested: true });
  expect([newSuggested.statusCode, newSuggested.json().term]).toEqual([200, DEFAULT_KNOWLEDGE_TERM]);
  const updated = await post({ ...base, id: whole.json().id, topic: '整年级条目', term: '三年级 上半学期' });
  expect([updated.statusCode, updated.json().term]).toEqual([200, '三年级 上半学期']);
};

const checkInvalidSaves = async ({ get, post }: Client) => {
  for (const bad of ['', '七年级', '一年级  上半学期', '一年级 上半学期 ', 'grade1', "一年级' OR 1=1--"]) {
    const res = await post({ ...base, topic: '坏条目', term: bad });
    expect([res.statusCode, res.json()], `bad term: ${JSON.stringify(bad)}`).toEqual([400, { code: 'bad_request' }]);
  }
  expect((await (await get('/api/knowledge?q=坏条目')).json()).total).toBe(0);
};

const FILTER_SEED = [
  { topic: 'G1-whole', term: '一年级', subject: 'math', state: 'review', learnedOn: '2026-12-01' },
  { topic: 'G1-s1', term: '一年级 上半学期', subject: 'math', state: 'review', learnedOn: '2026-12-01' },
  { topic: 'G1-s2', term: '一年级 下半学期', subject: 'math', state: 'learned', learnedOn: '2026-12-02' },
  { topic: 'G1-en', term: '一年级 上半学期', subject: 'english', state: 'review', learnedOn: '2026-12-01' },
  { topic: 'G2-whole', term: '二年级', subject: 'math', state: 'review', learnedOn: '2026-12-01' },
  { topic: 'G2-s1', term: '二年级 上半学期', subject: 'math', state: 'review', learnedOn: '2026-12-01' },
] as const;

const topicsFor = async ({ get }: Client, qs: string) => {
  const res = await get('/api/knowledge?' + qs);
  expect(res.statusCode).toBe(200);
  return (res.json().entries as Array<{ topic: string }>).map(e => e.topic).sort();
};

const checkFilterQueries = async (client: Client) => {
  for (const row of FILTER_SEED) expect((await client.post(row)).statusCode).toBe(200);
  expect(await topicsFor(client, 'term=' + encodeURIComponent('一年级 上半学期'))).toEqual(['G1-en', 'G1-s1']);
  expect(await topicsFor(client, 'term=' + encodeURIComponent('一年级 下半学期'))).toEqual(['G1-s2']);
  expect(await topicsFor(client, 'term=' + encodeURIComponent('一年级'))).toEqual(['G1-en', 'G1-s1', 'G1-s2', 'G1-whole']);
  expect(await topicsFor(client, 'term=' + encodeURIComponent('一年级') + '&subject=math&state=review&learnedOn=2026-12-01&q=G1')).toEqual(['G1-s1', 'G1-whole']);
  expect(await topicsFor(client, 'term=' + encodeURIComponent('一年级') + '&subject=math&state=review&learnedOn=2026-12-01&q=whole')).toEqual(['G1-whole']);
  expect(await topicsFor(client, 'term=' + encodeURIComponent('二年级'))).toEqual(['G2-s1', 'G2-whole']);
};

const checkFilterPagingAndErrors = async ({ get, post }: Client) => {
  for (let i = 0; i < 23; i++) {
    expect((await post({ ...base, topic: `分页-${i}`, term: i % 2 === 0 ? '三年级 上半学期' : '三年级' })).statusCode).toBe(200);
  }
  const p1 = (await get('/api/knowledge?term=' + encodeURIComponent('三年级') + '&page=1')).json();
  const p2 = (await get('/api/knowledge?term=' + encodeURIComponent('三年级') + '&page=2')).json();
  expect([p1.page, p1.size, p1.total, p1.entries.length]).toEqual([1, 20, 23, 20]);
  expect([p2.page, p2.size, p2.total, p2.entries.length]).toEqual([2, 20, 23, 3]);
  for (const bad of ['', '七年级', '一年级 上', "一年级' OR 1=1--"]) {
    const res = await get('/api/knowledge?term=' + encodeURIComponent(bad));
    expect([res.statusCode, res.json()]).toEqual([400, { code: 'bad_request' }]);
  }
};

const checkAllTermsProperty = async (client: Client) => {
  const all: Array<{ topic: string; term: KnowledgeTerm }> = [];
  for (const [i, term] of KNOWLEDGE_TERMS.entries()) {
    const topic = `term-prop-${i}`;
    expect((await client.post({ ...base, topic, term })).statusCode).toBe(200);
    all.push({ topic, term });
  }
  for (const filter of [...KNOWLEDGE_GRADES, ...KNOWLEDGE_TERMS]) {
    const allowed = new Set(matchingKnowledgeTerms(filter));
    const expected = all.filter(r => allowed.has(r.term)).map(r => r.topic).sort();
    expect(await topicsFor(client, 'term=' + encodeURIComponent(filter))).toEqual(expected);
  }
};

describe('T173 knowledge term tags', () => {
  it('BACKFILL: migrates pre-T173 DB rows to default term, defaults trigger inserts, and preserves custom term across rollback', () => {
    const db = createPreT173Db();
    try { checkBackfillAndRollback(db); } finally { db.close(); }
  });

  it('SAVE: saves valid whole-grade and semester terms, defaults omitted on create, preserves on edit/suggested, and rejects invalid values', async () => {
    const client = await setup();
    try { await checkValidSaves(client); await checkInvalidSaves(client); } finally { await client.close(); }
  });

  it('FILTER: filters exact semester and whole grade with combined filters, pagination, and rejects invalid term query', async () => {
    const client = await setup();
    try { await checkFilterQueries(client); await checkFilterPagingAndErrors(client); } finally { await client.close(); }
  });

  it('FILTER: matches every generated row across all 18 canonical terms and grade filters', async () => {
    const client = await setup();
    try { await checkAllTermsProperty(client); } finally { await client.close(); }
  });
});
