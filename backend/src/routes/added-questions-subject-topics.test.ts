import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildServer } from '../server';
import { openDb, type Db } from '../store/db';
import { saveKnowledge } from '../memory/knowledge';
import { testConfig } from '../test-config';

const tempDirs: string[] = [];
afterEach(() => { tempDirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })); });

const makeWorld = async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'tutor-t157-f35-'));
  tempDirs.push(dataDir);
  const db = openDb(':memory:');
  const config = testConfig({ dataDir, TUTOR_FOLLOWUP_ENABLED: '1' });
  const app = await buildServer({ db, config, brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }) });
  return { db, app, close: async () => { await app.close(); db.close(); } };
};
type World = Awaited<ReturnType<typeof makeWorld>>;

const seedTopic = (db: Db, subject: 'math' | 'english', topic: string) =>
  (saveKnowledge(db, { subject, topic, state: 'review', note: '', learnedOn: '2026-12-01', pitfalls: '' }, false, 1) as { id: number }).id;

const linksOf = (db: Db, id: string) =>
  (db.prepare('SELECT knowledgeId FROM knowledge_links WHERE attemptId=? AND linked=1 ORDER BY knowledgeId').all(id) as { knowledgeId: number }[])
    .map((r) => r.knowledgeId);

const snapshotOf = (db: Db, id: string) => ({
  row: db.prepare('SELECT subject, skill, question, student, correct, is_right, err, day FROM attempts WHERE id=?').get(id),
  kind: db.prepare('SELECT kind FROM added_questions WHERE attempt_id=?').get(id),
  links: linksOf(db, id),
  originals: db.prepare('SELECT question, subject FROM attempt_originals WHERE id=?').get(id) ?? null,
  review: db.prepare('SELECT attempt_id FROM attempt_reviews WHERE attempt_id=?').get(id) ?? null,
});

// Mirrors web/src/dashboard/add-question.ts toPatchPayload after a lost first POST answer.
const pagePatch = (over: Record<string, unknown>) => ({
  kind: 'wrong', subject: 'english', skill: 'Animals', day: '2026-12-20',
  question: 'What is this?', student: 'dog', correct: 'cat', right: false, err: 'careless', topics: [] as number[], ...over,
});

const seedMathAndPatchLost = async (w: World) => {
  const mathId = seedTopic(w.db, 'math', '加减法');
  const [en1, en2] = [seedTopic(w.db, 'english', 'Animals'), seedTopic(w.db, 'english', 'Colors')];
  const id = randomUUID();
  const postRes = await w.app.inject({
    method: 'POST', url: '/api/attempts/added',
    payload: { id, kind: 'wrong', subject: 'math', day: '2026-12-20', question: '3+5=', student: '9', correct: '8', err: 'careless', topics: [mathId] },
  });
  expect(postRes.statusCode).toBe(200);
  // First reply is lost: the page checks GET /api/attempts/:id, finds the row, then sends PATCH.
  const found = await w.app.inject(`/api/attempts/${id}`);
  expect(found.statusCode).toBe(200);
  expect(found.json()).toMatchObject({ id, subject: 'math', topics: [mathId] });
  return { id, en1, en2 };
};

const checkBadTopicUnchanged = async (w: World, id: string, en1: number) => {
  const beforeBad = snapshotOf(w.db, id);
  const badUnknown = await w.app.inject({
    method: 'PATCH', url: `/api/attempts/${id}`,
    payload: pagePatch({ subject: 'math', skill: '坏', question: '不应该改', kind: 'right', student: '8', correct: '8', right: true, err: '', topics: [99999] }),
  });
  expect(badUnknown.statusCode).toBe(400);
  expect(badUnknown.json().code).toBe('bad_topic');
  expect(snapshotOf(w.db, id)).toEqual(beforeBad);
  const badCross = await w.app.inject({
    method: 'PATCH', url: `/api/attempts/${id}`,
    payload: pagePatch({ subject: 'math', skill: '坏', question: '也不该改', topics: [en1] }),
  });
  expect(badCross.statusCode).toBe(400);
  expect(badCross.json().code).toBe('bad_topic');
  expect(snapshotOf(w.db, id)).toEqual(beforeBad);
};

const runSubjectChangeFlow = async (w: World) => {
  const { id, en1, en2 } = await seedMathAndPatchLost(w);
  const two = await w.app.inject({ method: 'PATCH', url: `/api/attempts/${id}`, payload: pagePatch({ topics: [en1, en2] }) });
  expect(two.statusCode).toBe(200);
  expect((await w.app.inject(`/api/attempts/${id}`)).json()).toMatchObject({ subject: 'english', skill: 'Animals', question: 'What is this?', topics: [en1, en2] });
  expect(linksOf(w.db, id)).toEqual([en1, en2]);
  const one = await w.app.inject({ method: 'PATCH', url: `/api/attempts/${id}`, payload: pagePatch({ skill: 'Colors', topics: [en2] }) });
  expect(one.statusCode).toBe(200);
  expect((await w.app.inject(`/api/attempts/${id}`)).json()).toMatchObject({ subject: 'english', skill: 'Colors', topics: [en2] });
  const none = await w.app.inject({ method: 'PATCH', url: `/api/attempts/${id}`, payload: pagePatch({ skill: 'Colors', topics: [] }) });
  expect(none.statusCode).toBe(200);
  expect((await w.app.inject(`/api/attempts/${id}`)).json()).toMatchObject({ subject: 'english', skill: '未分类', topics: [] });
  await checkBadTopicUnchanged(w, id, en1);
};

const checkRefusedPostRollback = async (w: World, en1: number, en2: number) => {
  const id2 = randomUUID();
  const postRes = await w.app.inject({
    method: 'POST', url: '/api/attempts/added',
    payload: { id: id2, kind: 'wrong', subject: 'english', day: '2026-12-20', question: 'banana?', student: 'pear', correct: 'banana', err: 'review', topics: [en1, en2] },
  });
  expect(postRes.statusCode).toBe(400);
  expect(postRes.json().code).toBe('bad_topic');
  expect(w.db.prepare('SELECT COUNT(*) AS n FROM attempts WHERE id=?').get(id2)).toEqual({ n: 0 });
  expect(w.db.prepare('SELECT COUNT(*) AS n FROM added_questions WHERE attempt_id=?').get(id2)).toEqual({ n: 0 });
  expect(w.db.prepare('SELECT COUNT(*) AS n FROM knowledge_links WHERE attemptId=?').get(id2)).toEqual({ n: 0 });
  expect(w.db.prepare('SELECT COUNT(*) AS n FROM attempt_reviews WHERE attempt_id=?').get(id2)).toEqual({ n: 0 });
};

const runRefusedLinkRollback = async (w: World) => {
  const mathId = seedTopic(w.db, 'math', '口算');
  const [en1, en2] = [seedTopic(w.db, 'english', 'Food'), seedTopic(w.db, 'english', 'Fruit')];
  const id = randomUUID();
  expect((await w.app.inject({
    method: 'POST', url: '/api/attempts/added',
    payload: { id, kind: 'wrong', subject: 'math', day: '2026-12-20', question: '2+2=', student: '5', correct: '4', err: 'careless', topics: [mathId] },
  })).statusCode).toBe(200);
  w.db.exec(`CREATE TRIGGER ignore_en2 BEFORE INSERT ON knowledge_links WHEN NEW.knowledgeId = ${en2} BEGIN SELECT RAISE(IGNORE); END;`);
  const before = snapshotOf(w.db, id);
  const patchRes = await w.app.inject({
    method: 'PATCH', url: `/api/attempts/${id}`,
    payload: pagePatch({ kind: 'wrong', subject: 'english', skill: 'Food', question: 'apple?', student: 'pear', correct: 'apple', err: 'review', topics: [en1, en2] }),
  });
  expect(patchRes.statusCode).toBe(400);
  expect(patchRes.json().code).toBe('bad_topic');
  expect(snapshotOf(w.db, id)).toEqual(before);
  await checkRefusedPostRollback(w, en1, en2);
};

describe('T157 F157.35 subject change and refused topic link rollback', () => {
  it('PATCH after a lost save updates subject and links two, one or zero topics atomically', { meta: { guards: ['R394.42'] } }, async () => {
    const w = await makeWorld();
    try { await runSubjectChangeFlow(w); } finally { await w.close(); }
  });

  it('rolls back PATCH and POST with bad_topic when setLink returns false', { meta: { guards: ['R394.43'] } }, async () => {
    const w = await makeWorld();
    try { await runRefusedLinkRollback(w); } finally { await w.close(); }
  });
});
