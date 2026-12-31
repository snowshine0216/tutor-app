import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KNOWLEDGE_GRADE, DEFAULT_KNOWLEDGE_SEMESTER, DEFAULT_KNOWLEDGE_TERM,
  KNOWLEDGE_GRADES, KNOWLEDGE_SEMESTERS, KNOWLEDGE_TERMS, formatKnowledgeTerm, matchingKnowledgeTerms,
  type KnowledgeGrade, type KnowledgeSemester, type KnowledgeTerm,
} from '@tutor/shared';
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

const createPreT178Db = () => {
  const db = new DatabaseSync(':memory:');
  db.exec(MIGRATIONS.join('\n'));
  db.exec(`CREATE TABLE schema_version(version INTEGER); INSERT INTO schema_version VALUES(${MIGRATIONS.length});`);
  db.exec("INSERT INTO knowledge VALUES('math','旧知识点','review','旧方法',1000)");
  return db;
};

const createPreT179Db = () => {
  const db = createPreT178Db();
  db.exec(`ALTER TABLE knowledge_details ADD COLUMN term TEXT NOT NULL DEFAULT '${DEFAULT_KNOWLEDGE_TERM}';
    INSERT INTO knowledge VALUES('math','二下旧行','review','旧方法',1100);
    UPDATE knowledge_details SET term='二年级 下半学期' WHERE topic='二下旧行';
    INSERT INTO knowledge VALUES('math','三年级整行','review','旧方法',1200);
    UPDATE knowledge_details SET term='三年级' WHERE topic='三年级整行';
    INSERT INTO knowledge VALUES('math','一年级整行','review','旧方法',1300);
    UPDATE knowledge_details SET term='一年级' WHERE topic='一年级整行';`);
  return db;
};

const checkBackfillAndRollback = (db: DatabaseSync) => {
  migrate(db);
  const byTopic = (t: string) => listKnowledge(db).find(k => k.topic === t);
  expect(byTopic('旧知识点')).toMatchObject({ grade: DEFAULT_KNOWLEDGE_GRADE, semester: DEFAULT_KNOWLEDGE_SEMESTER, term: DEFAULT_KNOWLEDGE_TERM });
  expect(byTopic('二下旧行')).toMatchObject({ grade: '二年级', semester: '下半学期', term: '二年级 下半学期' });
  expect(byTopic('三年级整行')).toMatchObject({ grade: '三年级', semester: '', term: '三年级' });
  expect(byTopic('一年级整行')).toMatchObject({ grade: '一年级', semester: '', term: '一年级' });
  const idx = db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='knowledge_details_grade_semester'").get();
  expect(idx).toEqual({ name: 'knowledge_details_grade_semester' });
  db.exec("INSERT INTO knowledge VALUES('english','触发器词','learned','hello',2000)");
  expect(byTopic('触发器词')).toMatchObject({ grade: DEFAULT_KNOWLEDGE_GRADE, semester: DEFAULT_KNOWLEDGE_SEMESTER, term: DEFAULT_KNOWLEDGE_TERM });
  saveKnowledge(db, { ...base, topic: '五上新行', note: '', grade: '五年级', semester: '上半学期' }, false, 3000);
  db.exec("UPDATE knowledge_details SET term='六年级 下半学期' WHERE topic='二下旧行'");
  db.exec(`UPDATE schema_version SET version=${MIGRATIONS.length - 1}`);
  migrate(db);
  expect(byTopic('二下旧行')).toMatchObject({ grade: '六年级', semester: '下半学期', term: '六年级 下半学期' });
  expect(byTopic('五上新行')).toMatchObject({ grade: '五年级', semester: '上半学期', term: '五年级 上半学期' });
};

const checkValidSaves = async ({ post }: Client) => {
  const def = await post({ ...base, topic: '默认条目' });
  expect(def.json()).toMatchObject({ grade: '一年级', semester: '上半学期', term: DEFAULT_KNOWLEDGE_TERM });
  const whole = await post({ ...base, topic: '整年级条目', grade: '一年级', semester: '' });
  expect(whole.json()).toMatchObject({ grade: '一年级', semester: '', term: '一年级' });
  const sem = await post({ ...base, topic: '二下条目', grade: '二年级', semester: '下半学期' });
  expect(sem.json()).toMatchObject({ grade: '二年级', semester: '下半学期', term: '二年级 下半学期' });
  const onlyGrade = await post({ ...base, id: sem.json().id, topic: '二下条目-改年级', grade: '四年级' });
  expect(onlyGrade.json()).toMatchObject({ grade: '四年级', semester: '下半学期', term: '四年级 下半学期' });
  const onlySem = await post({ ...base, id: sem.json().id, topic: '二下条目-改学期', semester: '' });
  expect(onlySem.json()).toMatchObject({ grade: '四年级', semester: '', term: '四年级' });
  const legacyCreate = await post({ ...base, topic: '旧字段创建', term: '三年级 下半学期' });
  expect(legacyCreate.json()).toMatchObject({ grade: '三年级', semester: '下半学期', term: '三年级 下半学期' });
};

const checkPreservationAndSuggested = async ({ post }: Client) => {
  const row = (await post({ ...base, topic: '保留测试', grade: '五年级', semester: '下半学期' })).json();
  const keptEdit = await post({ ...base, id: row.id, topic: '保留测试-改' });
  expect(keptEdit.json()).toMatchObject({ grade: '五年级', semester: '下半学期', term: '五年级 下半学期' });
  const keptUpsert = await post({ ...base, topic: '保留测试-改', state: 'learned' });
  expect(keptUpsert.json()).toMatchObject({ grade: '五年级', semester: '下半学期', term: '五年级 下半学期' });
  const keptSuggested = await post({ ...base, topic: '保留测试-改', grade: '六年级', semester: '上半学期', suggested: true });
  expect(keptSuggested.json()).toMatchObject({ grade: '五年级', semester: '下半学期', term: '五年级 下半学期' });
  const newSuggested = await post({ ...base, topic: '建议新词', suggested: true });
  expect(newSuggested.json()).toMatchObject({ grade: '一年级', semester: '上半学期', term: DEFAULT_KNOWLEDGE_TERM });
  const matching = await post({ ...base, topic: '兼容双写', grade: '二年级', term: '二年级 下半学期' });
  expect(matching.json()).toMatchObject({ grade: '二年级', semester: '下半学期', term: '二年级 下半学期' });
};

const checkInvalidSaves = async ({ get, post }: Client) => {
  const invalidPayloads = [
    { grade: '' }, { grade: '七年级' }, { semester: '第三学期' }, { semester: '上半学期 ' },
    { term: '' }, { term: '七年级' }, { term: '一年级  上半学期' },
    { grade: '三年级', term: '二年级 下半学期' }, { semester: '上半学期', term: '二年级 下半学期' },
    { semester: '', term: '二年级 下半学期' }, { semester: '上半学期', term: '二年级' },
  ];
  for (const bad of invalidPayloads) {
    const res = await post({ ...base, topic: '坏条目', ...bad });
    expect([res.statusCode, res.json()], JSON.stringify(bad)).toEqual([400, { code: 'bad_request' }]);
  }
  expect((await (await get('/api/knowledge?q=坏条目')).json()).total).toBe(0);
};

const FILTER_SEED = [
  { topic: 'G1-whole', grade: '一年级', semester: '', subject: 'math', state: 'review', learnedOn: '2026-12-01' },
  { topic: 'G1-s1', grade: '一年级', semester: '上半学期', subject: 'math', state: 'review', learnedOn: '2026-12-01' },
  { topic: 'G1-s2', grade: '一年级', semester: '下半学期', subject: 'math', state: 'learned', learnedOn: '2026-12-02' },
  { topic: 'G1-en', grade: '一年级', semester: '上半学期', subject: 'english', state: 'review', learnedOn: '2026-12-01' },
  { topic: 'G2-whole', grade: '二年级', semester: '', subject: 'math', state: 'review', learnedOn: '2026-12-01' },
  { topic: 'G2-s1', grade: '二年级', semester: '上半学期', subject: 'math', state: 'review', learnedOn: '2026-12-01' },
] as const;

const topicsFor = async ({ get }: Client, qs: string) => {
  const res = await get('/api/knowledge?' + qs);
  expect(res.statusCode).toBe(200);
  return (res.json().entries as Array<{ topic: string }>).map(e => e.topic).sort();
};

const enc = encodeURIComponent;

const checkFilterQueries = async (client: Client) => {
  for (const row of FILTER_SEED) expect((await client.post(row)).statusCode).toBe(200);
  expect(await topicsFor(client, `grade=${enc('一年级')}`)).toEqual(['G1-en', 'G1-s1', 'G1-s2', 'G1-whole']);
  expect(await topicsFor(client, `semester=${enc('上半学期')}`)).toEqual(['G1-en', 'G1-s1', 'G2-s1']);
  expect(await topicsFor(client, `semester=${enc('下半学期')}`)).toEqual(['G1-s2']);
  expect(await topicsFor(client, `grade=${enc('一年级')}&semester=${enc('上半学期')}`)).toEqual(['G1-en', 'G1-s1']);
  expect(await topicsFor(client, `grade=${enc('一年级')}&subject=math&state=review&learnedOn=2026-12-01&q=G1`)).toEqual(['G1-s1', 'G1-whole']);
  expect(await topicsFor(client, `term=${enc('一年级')}`)).toEqual(['G1-en', 'G1-s1', 'G1-s2', 'G1-whole']);
  expect(await topicsFor(client, `term=${enc('一年级 上半学期')}`)).toEqual(['G1-en', 'G1-s1']);
};

const checkFilterPagingAndErrors = async ({ get, post }: Client) => {
  for (let i = 0; i < 23; i++) {
    const row = { ...base, topic: `分页-${i}`, grade: '三年级', semester: i % 2 === 0 ? '上半学期' : '' };
    expect((await post(row)).statusCode).toBe(200);
  }
  const p1 = (await get(`/api/knowledge?grade=${enc('三年级')}&page=1`)).json();
  const p2 = (await get(`/api/knowledge?grade=${enc('三年级')}&page=2`)).json();
  expect([p1.page, p1.size, p1.total, p1.entries.length]).toEqual([1, 20, 23, 20]);
  expect([p2.page, p2.size, p2.total, p2.entries.length]).toEqual([2, 20, 23, 3]);
  const badQueries = [
    `grade=`, `grade=${enc('七年级')}`, `grade=${enc('一年级')}&grade=${enc('二年级')}`,
    `semester=`, `semester=${enc('全部')}`, `semester=${enc('上半学期')}&semester=${enc('下半学期')}`,
    `term=`, `term=${enc('七年级')}`, `term=${enc("一年级' OR 1=1--")}`,
  ];
  for (const qs of badQueries) {
    const res = await get('/api/knowledge?' + qs);
    expect([res.statusCode, res.json()], qs).toEqual([400, { code: 'bad_request' }]);
  }
};

const seedAllTerms = async (client: Client) => {
  const all: Array<{ topic: string; grade: KnowledgeGrade; semester: KnowledgeSemester; term: KnowledgeTerm }> = [];
  for (const [i, grade] of KNOWLEDGE_GRADES.entries()) {
    for (const [j, semester] of (['', ...KNOWLEDGE_SEMESTERS] as const).entries()) {
      const topic = `prop-${i}-${j}`;
      expect((await client.post({ ...base, topic, grade, semester })).statusCode).toBe(200);
      all.push({ topic, grade, semester, term: formatKnowledgeTerm(grade, semester) });
    }
  }
  return all;
};

const checkAllTermsProperty = async (client: Client) => {
  const all = await seedAllTerms(client);
  for (const grade of KNOWLEDGE_GRADES) {
    expect(await topicsFor(client, `grade=${enc(grade)}`)).toEqual(all.filter(r => r.grade === grade).map(r => r.topic).sort());
  }
  for (const semester of KNOWLEDGE_SEMESTERS) {
    expect(await topicsFor(client, `semester=${enc(semester)}`)).toEqual(all.filter(r => r.semester === semester).map(r => r.topic).sort());
  }
  for (const filter of [...KNOWLEDGE_GRADES, ...KNOWLEDGE_TERMS]) {
    const allowed = new Set(matchingKnowledgeTerms(filter));
    expect(await topicsFor(client, `term=${enc(filter)}`)).toEqual(all.filter(r => allowed.has(r.term)).map(r => r.topic).sort());
  }
};

describe('T179 knowledge grade & semester split', () => {
  it('BACKFILL: migrates pre-T179 DB rows from term to grade+semester, defaults trigger inserts, and reconciles rollback writes', () => {
    const db = createPreT179Db(); try { checkBackfillAndRollback(db); } finally { db.close(); }
  });
  it('SAVE: saves valid grade/semester, defaults omitted on create, preserves independently on edit/suggested, rejects conflicts', async () => {
    const client = await setup(); try { await checkValidSaves(client); await checkPreservationAndSuggested(client); await checkInvalidSaves(client); } finally { await client.close(); }
  });
  it('FILTER: filters grade alone, semester alone exact, combined, legacy term, pagination, and rejects invalid params', async () => {
    const client = await setup(); try { await checkFilterQueries(client); await checkFilterPagingAndErrors(client); } finally { await client.close(); }
  });
  it('FILTER: matches every generated row across all 6 grades, 2 exact semesters, and 18 legacy terms', async () => {
    const client = await setup(); try { await checkAllTermsProperty(client); } finally { await client.close(); }
  });
});
