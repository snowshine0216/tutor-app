import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveProfile } from '@tutor/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { buildServer } from '../server';
import { migrate, openDb, type Db } from '../store/db';
import { saveAttempts, toAttempt } from '../memory/attempts';
import { saveKnowledge } from '../memory/knowledge';
import { testConfig } from '../test-config';
import { voiceTools } from './voice';
import { OFF } from '../figures/feature';
import { fakeProvider } from '../brain/fake';
import { b64, jpeg } from '../figures/test-images';

const tempDirs: string[] = [];
afterEach(() => tempDirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

const makeWorld = async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'tutor-t157-'));
  tempDirs.push(dataDir);
  const db = openDb(':memory:');
  const config = testConfig({ dataDir, TUTOR_FOLLOWUP_ENABLED: '1' });
  const app = await buildServer({ db, config, brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }) });
  return { db, app, config, close: async () => { await app.close(); db.close(); } };
};
type World = Awaited<ReturnType<typeof makeWorld>>;
const postAdded = (w: World, payload: Record<string, unknown>) =>
  w.app.inject({ method: 'POST', url: '/api/attempts/added', payload });
const jpegBase64 = () => b64(jpeg(16, 16));
const topicOf = (db: Db, subject: 'math' | 'chinese' | 'english', topic: string) =>
  saveKnowledge(db, { subject, topic, state: 'review', note: '笔记', learnedOn: '2026-12-01', pitfalls: '易错' }, false, 1) as { id: number };
const basePayload = (over: Record<string, unknown> = {}) => ({
  id: randomUUID(), kind: 'wrong', subject: 'math', day: '2026-12-20',
  question: '3 + 5 =', student: '9', correct: '8', err: 'careless', topics: [] as number[], ...over,
});
const fmtDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const idsOf = async (w: World, url: string) => ((await w.app.inject(url)).json().rows as { id: string }[]).map((r) => r.id);

const checkThreeKinds = async (w: World) => {
  const t1 = topicOf(w.db, 'math', '加'.repeat(90)), t2 = topicOf(w.db, 'math', '口算');
  const wrong = basePayload({ err: 'review', topics: [t1.id, t2.id] });
  const right = basePayload({ kind: 'right', student: '8', err: 'careless', topics: [] });
  const saved = basePayload({ kind: 'saved', student: '99', correct: '', err: 'review', topics: [t2.id] });
  const codes = await Promise.all([wrong, right, saved].map(async (p) => (await postAdded(w, p)).statusCode));
  expect(codes).toEqual([200, 200, 200]);
  const rows = (await w.app.inject('/api/attempts?source=added')).json().rows as Record<string, unknown>[];
  const byId = new Map(rows.map((r) => [String(r.id), r]));
  expect(byId.get(wrong.id)).toMatchObject({ source: 'practice', added: 'wrong', right: false, err: 'review', skill: '加'.repeat(80) });
  expect(byId.get(right.id)).toMatchObject({ source: 'practice', added: 'right', right: true, err: '', skill: '未分类' });
  expect(byId.get(saved.id)).toMatchObject({ source: 'practice', added: 'saved', right: false, err: '', student: '', correct: '', skill: '口算' });
  expect(w.db.prepare('SELECT attempt_id FROM attempt_reviews').all()).toEqual([{ attempt_id: wrong.id }]);
  expect((w.db.prepare('SELECT COUNT(*) AS n FROM knowledge_links WHERE attemptId=? AND linked=1').get(wrong.id) as { n: number }).n).toBe(2);
};

const checkBadInputsAndRetry = async (w: World) => {
  const en = topicOf(w.db, 'english', 'Animals');
  const [bad1, bad2] = [await postAdded(w, basePayload({ topics: [99999] })), await postAdded(w, basePayload({ topics: [en.id] }))];
  expect([bad1.statusCode, bad1.json().code]).toEqual([400, 'bad_topic']);
  expect([bad2.statusCode, bad2.json().code]).toEqual([400, 'bad_topic']);
  expect(w.db.prepare('SELECT COUNT(*) AS n FROM attempts').get()).toEqual({ n: 0 });
  expect((await postAdded(w, { ...basePayload(), extra: 1 })).statusCode).toBe(400);
  const now = new Date();
  expect((await postAdded(w, basePayload({ day: fmtDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2)) }))).statusCode).toBe(400);
  const item = basePayload();
  const [first, retry] = [await postAdded(w, item), await postAdded(w, item)];
  expect([first.statusCode, retry.json()]).toEqual([200, first.json()]);
  expect((await postAdded(w, { ...item, question: '4 + 4 =' })).statusCode).toBe(409);
  const existingId = randomUUID();
  saveAttempts(w.db, [toAttempt({ source: 'homework', subject: 'math', skill: 's', question: '1+1', student: '2', correct: '2', right: true, err: '' }, now, existingId)]);
  expect((await postAdded(w, basePayload({ id: existingId }))).statusCode).toBe(409);
};

const checkFilterResults = async (w: World, savedId: string, topicId: number) => {
  expect(await idsOf(w, '/api/attempts?source=practice')).toEqual(['pr1']);
  expect(await idsOf(w, '/api/attempts?source=added')).toEqual([savedId]);
  expect(await idsOf(w, '/api/attempts?result=wrong')).toEqual(['hw1']);
  expect(await idsOf(w, '/api/attempts?result=right')).toEqual(['pr1']);
  expect(await idsOf(w, '/api/attempts?result=saved')).toEqual([savedId]);
  expect(await idsOf(w, `/api/attempts?knowledgeId=${topicId}`)).toContain(savedId);
  expect(await idsOf(w, `/api/attempts?knowledgeId=${topicId}&result=wrong`)).not.toContain(savedId);
  expect('added' in (await w.app.inject('/api/attempts?source=homework')).json().rows[0]).toBe(false);
};

const checkFiltersAndIsolation = async (w: World) => {
  const t = topicOf(w.db, 'math', '凑十法');
  saveAttempts(w.db, [
    toAttempt({ source: 'homework', subject: 'math', skill: '凑十法', question: '8+5=', student: '12', correct: '13', right: false, err: 'careless' }, new Date('2026-12-20'), 'hw1'),
    toAttempt({ source: 'practice', subject: 'math', skill: '凑十法', question: '7+4=', student: '11', correct: '11', right: true, err: '' }, new Date('2026-12-21'), 'pr1'),
  ]);
  const [bSum, bKnow] = [(await w.app.inject('/api/summary')).json(), (await w.app.inject('/api/knowledge')).json()];
  const tools = voiceTools({ db: w.db, config: w.config, figures: OFF, brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }) }, {} as never, resolveProfile());
  const bVoice = tools.learner();
  const saved = basePayload({ kind: 'saved', question: '6+7=', correct: '', topics: [t.id] });
  expect((await postAdded(w, saved)).statusCode).toBe(200);
  expect([(await w.app.inject('/api/summary')).json(), (await w.app.inject('/api/knowledge')).json(), tools.learner()]).toEqual([bSum, bKnow, bVoice]);
  await checkFilterResults(w, saved.id, t.id);
};

const checkPatchAndPhotos = async (w: World) => {
  saveAttempts(w.db, [toAttempt({ source: 'homework', subject: 'math', skill: 's', question: '1+1=', student: '2', correct: '2', right: true, err: '' }, new Date('2026-12-20'), 'hw1')]);
  const patch = (id: string, body: object) => w.app.inject({ method: 'PATCH', url: `/api/attempts/${id}`, payload: body });
  expect((await patch('hw1', { subject: 'math', skill: 's', question: '1+1=', student: '2', correct: '2', right: true, err: '', day: '2026-12-20', kind: 'saved' })).statusCode).toBe(400);
  const saved = basePayload({ kind: 'saved', question: '3+5=', correct: '' });
  await postAdded(w, saved);
  expect((await patch(saved.id, { subject: 'math', skill: '未分类', question: '3+5=', student: '', correct: '', right: false, err: '', day: '2026-12-20' })).statusCode).toBe(200);
  expect(await idsOf(w, '/api/attempts?result=saved')).toEqual([saved.id]);
  const upload = await w.app.inject({ method: 'PUT', url: `/api/attempts/${saved.id}/photo`, payload: { image: jpegBase64(), mime: 'image/jpeg' } });
  const photoUrl = upload.json().photo.url as string;
  expect([upload.statusCode, (await w.app.inject(photoUrl)).statusCode]).toEqual([200, 200]);
  expect((await patch(saved.id, { subject: 'math', skill: '未分类', question: '3+5=', student: '8', correct: '8', right: true, err: '', day: '2026-12-20', kind: 'right' })).statusCode).toBe(200);
  expect((await w.app.inject('/api/attempts?result=right')).json().rows[0]).toMatchObject({ id: saved.id, added: 'right', right: true });
  expect((await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: [saved.id] } })).statusCode).toBe(200);
  expect((await w.app.inject(photoUrl)).statusCode).toBe(404);
};

const makePracticeWorld = async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'tutor-t157-prac-'));
  tempDirs.push(dataDir);
  const db = openDb(':memory:');
  const items = [1, 2, 3, 4, 5, 6].map((l) => ({
    level: l, q_zh: l % 3 === 1 ? `9 + ${l} = ?` : l % 3 === 2 ? `□ + 1 = ${10 + l}` : `小猫有9条鱼，又得到${l}条，一共有几条？`,
    q_en: '', answer: String(9 + l), check: { kind: 'arith', expr: `9+${l}` }, choices: [], hint_zh: '想想看', hint_en: '',
  }));
  const provider = fakeProvider([JSON.stringify({ tip: { zh: '先算', examples: ['3 + 5 = 8'], mistake: '别粗心' }, items })]);
  const app = await buildServer({ db, config: testConfig({ dataDir, TUTOR_FOLLOWUP_ENABLED: '1' }), brainFor: () => ({ provider, effort: 'off' as const }), pickBrain: () => ({ provider, effort: 'off' as const }) });
  return { db, app, provider, close: async () => { await app.close(); db.close(); } };
};

describe('T157 POST /api/attempts/added and migration 18', () => {
  it('saves wrong, right and saved with topics in one transaction and supports re-migration after rollback', { meta: { guards: ['R394.1'] } }, async () => {
    const w = await makeWorld();
    try { await checkThreeKinds(w); w.db.exec('UPDATE schema_version SET version = 17'); migrate(w.db); expect(w.db.prepare('SELECT COUNT(*) AS n FROM added_questions').get()).toEqual({ n: 3 }); }
    finally { await w.close(); }
  });
  it('refuses bad topic, unknown field, future day beyond tomorrow, and handles idempotent retry and 409', { meta: { guards: ['R394.2'] } }, async () => {
    const w = await makeWorld();
    try { await checkBadInputsAndRetry(w); } finally { await w.close(); }
  });
  it('enforces calculator rules: wrong/right refuse wrong marks; saved allows empty answer but refuses wrong filled answer', { meta: { guards: ['R394.3'] } }, async () => {
    const w = await makeWorld();
    try {
      const bad = [basePayload({ kind: 'wrong', student: '8', correct: '8' }), basePayload({ kind: 'wrong', student: '9', correct: '9' }),
        basePayload({ kind: 'saved', correct: '9' }), basePayload({ kind: 'saved', question: '9 ○ 6+4', correct: '>' })];
      expect(await Promise.all(bad.map(async (p) => (await postAdded(w, p)).statusCode))).toEqual([400, 400, 400, 400]);
      expect([(await postAdded(w, basePayload({ kind: 'saved', correct: '' }))).statusCode, (await postAdded(w, basePayload({ kind: 'saved', question: '9 ○ 6+4', correct: '<' }))).statusCode]).toEqual([200, 200]);
    } finally { await w.close(); }
  });
});

describe('T157 isolation, filters, PATCH kind and photos', () => {
  it('filters source=added separately from practice and keeps saved out of wrong/right and all figures', { meta: { guards: ['R394.4'] } }, async () => {
    const w = await makeWorld();
    try { await checkFiltersAndIsolation(w); } finally { await w.close(); }
  });
  it('PATCH accepts optional kind for own questions only, keeps saved without kind, and supports photos/delete', { meta: { guards: ['R394.5'] } }, async () => {
    const w = await makeWorld();
    try { await checkPatchAndPhotos(w); } finally { await w.close(); }
  });
  it('POST /api/practice accepts chosen saved questions without calling them wrong and never auto-picks them', { meta: { guards: ['R394.15'] } }, async () => {
    const w = await makePracticeWorld();
    try {
      const t = topicOf(w.db, 'math', '口算练习');
      const saved = basePayload({ kind: 'saved', question: '收藏题 9+8=', correct: '17', topics: [t.id] });
      await w.app.inject({ method: 'POST', url: '/api/attempts/added', payload: saved });
      const chosen = await w.app.inject({ method: 'POST', url: '/api/practice', payload: { subject: 'math', skill: '口算练习', count: 6, attemptIds: [saved.id], useMistakes: true, mistakes: [{ question: '收藏题 9+8=', student: '', correct: '17', saved: true }] } });
      expect([chosen.statusCode, w.provider.calls[0].prompt.includes('The parent saved this question to practise: "收藏题 9+8="')]).toEqual([200, true]);
      expect(w.provider.calls[0].prompt).not.toMatch(/got this wrong|left it blank/);
      const auto = await w.app.inject({ method: 'POST', url: '/api/practice', payload: { subject: 'math', skill: '口算练习', count: 6, knowledgeIds: [t.id], useMistakes: true } });
      expect([auto.statusCode, w.provider.calls[1].prompt.includes('收藏题 9+8=')]).toEqual([200, false]);
    } finally { await w.close(); }
  });
});
