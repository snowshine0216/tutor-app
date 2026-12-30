import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildServer } from '../server';
import { openDb, type Db } from '../store/db';
import { listAttemptsWithSaved, saveAttempts, toAttempt } from '../memory/attempts';
import { saveKnowledge } from '../memory/knowledge';
import { OFF } from '../figures/feature';
import { b64, jpeg } from '../figures/test-images';
import { testConfig } from '../test-config';

const tempDirs: string[] = [];
afterEach(() => tempDirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

const makeWorld = async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'tutor-t157-rep-'));
  tempDirs.push(dataDir);
  const db = openDb(':memory:');
  const config = testConfig({ dataDir, TUTOR_FOLLOWUP_ENABLED: '1' });
  const app = await buildServer({ db, config, brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }) });
  return { db, app, config, close: async () => { await app.close(); db.close(); } };
};
type World = Awaited<ReturnType<typeof makeWorld>>;
const postAdded = (w: World, payload: Record<string, unknown>) =>
  w.app.inject({ method: 'POST', url: '/api/attempts/added', payload });
const topicOf = (db: Db, topic: string) =>
  saveKnowledge(db, { subject: 'math', topic, state: 'review', note: '', learnedOn: '2026-12-01', pitfalls: '' }, false, 1) as { id: number };
const basePayload = (over: Record<string, unknown> = {}) => ({
  id: randomUUID(), kind: 'wrong', subject: 'math', day: '2026-12-20',
  question: '3 + 5 =', student: '9', correct: '8', err: 'careless', topics: [] as number[], ...over,
});

const patchBody = (over: Record<string, unknown>) => ({
  subject: 'math', skill: '旧技能', question: '3 + 5 =', student: '9', correct: '8', right: false, err: 'careless', day: '2026-12-20', ...over,
});

const checkPatchTopics = async (w: World) => {
  const [t1, t2] = [topicOf(w.db, '加减法'), topicOf(w.db, '应用题')];
  const en = saveKnowledge(w.db, { subject: 'english', topic: 'Animals', state: 'review', note: '', learnedOn: '2026-12-01', pitfalls: '' }, false, 1) as { id: number };
  const item = basePayload({ topics: [t1.id] });
  await postAdded(w, item);
  const links = () => (w.db.prepare('SELECT knowledgeId FROM knowledge_links WHERE attemptId=? ORDER BY knowledgeId').all(item.id) as { knowledgeId: number }[]).map((r) => r.knowledgeId);
  expect(links()).toEqual([t1.id]);
  expect((await w.app.inject({ method: 'PATCH', url: `/api/attempts/${item.id}`, payload: patchBody({ topics: [t2.id] }) })).statusCode).toBe(200);
  expect([links(), (await w.app.inject(`/api/attempts/${item.id}`)).json().skill]).toEqual([[t2.id], '应用题']);
  expect((await w.app.inject({ method: 'PATCH', url: `/api/attempts/${item.id}`, payload: patchBody({ question: '不应该改', topics: [en.id] }) })).statusCode).toBe(400);
  expect([links(), (await w.app.inject(`/api/attempts/${item.id}`)).json().question]).toEqual([[t2.id], '3 + 5 =']);
  expect((await w.app.inject({ method: 'PATCH', url: `/api/attempts/${item.id}`, payload: patchBody({ topics: [] }) })).statusCode).toBe(200);
  expect([links(), (await w.app.inject(`/api/attempts/${item.id}`)).json().skill]).toEqual([[], '未分类']);
};

describe('T157 review repair backend tests', () => {
  it('refuses full-width maths mark that disagrees with calculator and accepts full-width right answer', { meta: { guards: ['R394.19'] } }, async () => {
    const w = await makeWorld();
    try {
      const bad = await postAdded(w, basePayload({ kind: 'right', question: '３＋４＝', student: '9', correct: '9' }));
      expect(bad.statusCode).toBe(400);
      const ok = await postAdded(w, basePayload({ kind: 'right', question: '3+4=', student: '７', correct: '７' }));
      expect(ok.statusCode).toBe(200);
      const savedBad = await postAdded(w, basePayload({ kind: 'saved', question: '３＋４＝', student: '', correct: '９' }));
      expect(savedBad.statusCode).toBe(400);
    } finally { await w.close(); }
  });

  it('keeps every homework row when own questions sit on top of listAttemptsWithSaved limit', { meta: { guards: ['R394.20'] } }, () => {
    const db = openDb(':memory:');
    try {
      const hw = [1, 2, 3].map((i) => toAttempt({ source: 'homework', subject: 'math', skill: 's', question: `1+${i}=`, student: '0', correct: String(1 + i), right: false, err: 'careless' }, new Date(1000 + i), `hw${i}`));
      saveAttempts(db, hw);
      const saved = toAttempt({ source: 'practice', subject: 'math', skill: 's', question: '9+9=', student: '', correct: '', right: false, err: '' }, new Date(9000), 'own-saved');
      saveAttempts(db, [saved]);
      db.prepare('INSERT INTO added_questions(attempt_id, kind, created) VALUES (?,?,?)').run('own-saved', 'saved', 9000);
      const ids = listAttemptsWithSaved(db, OFF, 3).map((a) => a.id);
      expect(ids).toEqual(['own-saved', 'hw3', 'hw2', 'hw1']);
    } finally { db.close(); }
  });

  it('serves GET /api/attempts/:id for active rows and 404 for missing or deleted rows', { meta: { guards: ['R394.21'] } }, async () => {
    const w = await makeWorld();
    try {
      const t = topicOf(w.db, '凑十法');
      const item = basePayload({ topics: [t.id] });
      expect((await w.app.inject(`/api/attempts/${item.id}`)).statusCode).toBe(404);
      await postAdded(w, item);
      const found = await w.app.inject(`/api/attempts/${item.id}`);
      expect(found.statusCode).toBe(200);
      expect(found.json()).toMatchObject({ id: item.id, question: '3 + 5 =', added: 'wrong', topics: [t.id] });
      await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: [item.id] } });
      expect((await w.app.inject(`/api/attempts/${item.id}`)).statusCode).toBe(404);
    } finally { await w.close(); }
  });

  it('rolls back attempts and added_questions when topic linking fails mid-save', { meta: { guards: ['R394.22'] } }, async () => {
    const w = await makeWorld();
    try {
      const t = topicOf(w.db, '口算');
      w.db.exec(`CREATE TRIGGER fail_link BEFORE INSERT ON knowledge_links BEGIN SELECT RAISE(ABORT, 'link boom'); END;`);
      const res = await postAdded(w, basePayload({ topics: [t.id] }));
      expect(res.statusCode).toBe(500);
      expect(w.db.prepare('SELECT COUNT(*) AS n FROM attempts').get()).toEqual({ n: 0 });
      expect(w.db.prepare('SELECT COUNT(*) AS n FROM added_questions').get()).toEqual({ n: 0 });
    } finally { await w.close(); }
  });

  it('returns 409 when retrying the same id with different topics or after deletion', { meta: { guards: ['R394.23'] } }, async () => {
    const w = await makeWorld();
    try {
      const t1 = topicOf(w.db, '加减法');
      const t2 = topicOf(w.db, '应用题');
      const item = basePayload({ topics: [t1.id] });
      expect((await postAdded(w, item)).statusCode).toBe(200);
      expect((await postAdded(w, { ...item, topics: [t2.id] })).statusCode).toBe(409);
      await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: [item.id] } });
      expect((await postAdded(w, item)).statusCode).toBe(409);
    } finally { await w.close(); }
  });

  it('cleans up orphan photo files for deleted 只是收藏 rows', { meta: { guards: ['R394.24'] } }, async () => {
    const w = await makeWorld();
    try {
      const saved = basePayload({ kind: 'saved', student: '', correct: '' });
      await postAdded(w, saved);
      const up = await w.app.inject({ method: 'PUT', url: `/api/attempts/${saved.id}/photo`, payload: { image: b64(jpeg(16, 16)), mime: 'image/jpeg' } });
      expect(up.statusCode).toBe(200);
      const file = (w.db.prepare('SELECT file FROM attempt_photos WHERE attempt_id=?').get(saved.id) as { file: string }).file;
      const diskPath = join(w.config.dataDir, 'photos', file);
      expect(existsSync(diskPath)).toBe(true);
      await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: [saved.id] } });
      expect(existsSync(diskPath)).toBe(false);
    } finally { await w.close(); }
  });

  it('PATCH accepts a change of only kind for an own question', { meta: { guards: ['R394.25'] } }, async () => {
    const w = await makeWorld();
    try {
      const item = basePayload({ kind: 'wrong', question: '小明有几颗糖？', student: '', correct: '' });
      await postAdded(w, item);
      const res = await w.app.inject({
        method: 'PATCH', url: `/api/attempts/${item.id}`,
        payload: { subject: 'math', skill: '未分类', question: '小明有几颗糖？', student: '', correct: '', right: false, err: '', day: '2026-12-20', kind: 'saved' },
      });
      expect(res.statusCode).toBe(200);
      const row = w.db.prepare('SELECT kind FROM added_questions WHERE attempt_id=?').get(item.id);
      expect(row).toEqual({ kind: 'saved' });
    } finally { await w.close(); }
  });

  it('PATCH stores a changed topic list, clears it when empty, and refuses another subject topic without changing DB', { meta: { guards: ['R394.36'] } }, async () => {
    const w = await makeWorld();
    try { await checkPatchTopics(w); } finally { await w.close(); }
  });

  it('includes photo url in GET /api/attempts/:id and omits it after removal', { meta: { guards: ['R395.37'] } }, async () => {
    const w = await makeWorld();
    try {
      const item = basePayload();
      await postAdded(w, item);
      const up = await w.app.inject({ method: 'PUT', url: `/api/attempts/${item.id}/photo`, payload: { image: b64(jpeg(16, 16)), mime: 'image/jpeg' } });
      expect(up.statusCode).toBe(200);
      const photoUrl = up.json().photo.url as string;
      expect((await w.app.inject(`/api/attempts/${item.id}`)).json().photo).toEqual({ url: photoUrl });
      await w.app.inject({ method: 'DELETE', url: `/api/attempts/${item.id}/photo` });
      expect((await w.app.inject(`/api/attempts/${item.id}`)).json().photo).toBeUndefined();
    } finally { await w.close(); }
  });
});
