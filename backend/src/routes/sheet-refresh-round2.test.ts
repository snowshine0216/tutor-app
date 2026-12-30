import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { b64, jpeg } from '../figures/test-images';
import { listKnowledge } from '../memory/knowledge';
import { linkedMistakes } from '../memory/links';
import { hashOf, openPhotoWorld, readReply as enReadReply, writeTrace, type World } from '../photos/test-helpers';
import { Q1, Q2, Q3, openRefreshWorld, readReply, reviewQuestion, rowsOf, setDay, summaryOf, type RefreshWorld } from './sheet-refresh-helpers';

let rw: RefreshWorld | undefined;
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); });
afterEach(async () => {
  await rw?.close();
  rw = undefined;
  vi.useRealTimers();
});

const topicOf = async (w: RefreshWorld) => {
  const res = await w.post('/api/knowledge', { subject: 'math', state: 'learned', topic: '加法' });
  expect(res.statusCode).toBe(200);
  return (res.json() as { id: number }).id;
};

const assertNoB = async (w: RefreshWorld, topicId: number, figuresOn: boolean) => {
  const settings = (await w.get('/api/settings')).json() as { features: { figures: boolean } };
  expect(settings.features.figures).toBe(figuresOn);
  const rows = await rowsOf(w);
  expect(rows.total).toBe(2);
  expect(rows.rows.map((r) => r.question).sort()).toEqual([Q1.question, Q3.question].sort());
  expect(rows.rows.find((r) => r.question === Q1.question)).toMatchObject({ day: '2026-12-12', failCount: 2 });
  expect(rows.rows.find((r) => r.question === Q3.question)).toMatchObject({ day: '2026-12-13', failCount: 2 });
  expect((await summaryOf(w)).total).toBe(2);
  const topics = (await w.get(`/api/knowledge?id=${topicId}`)).json() as { entries: { stats: { total: number; wrong: number } }[] };
  expect(topics.entries[0].stats).toEqual({ total: 1, wrong: 1, recent: [expect.objectContaining({ question: Q1.question })] });
  expect(linkedMistakes(w.db, w.figures, listKnowledge(w.db)).map((m) => m.question)).toEqual([Q1.question]);
  expect(w.learnerSummary().total).toBe(2);
};

const runAllRefreshed = async (env: Record<string, string> = {}, figuresOn = false) => {
  vi.setSystemTime(setDay(2026, 12, 10));
  rw = await openRefreshWorld([
    readReply([{ sentence: Q1.question, answer: Q1.correct }]),
    readReply([{ sentence: Q3.question, answer: Q3.correct }]),
  ], env);
  const topicId = await topicOf(rw);
  expect((await rw.post('/api/attempts', { attempts: [Q1, Q2, Q3] })).statusCode).toBe(200);
  vi.setSystemTime(setDay(2026, 12, 11));
  expect((await rw.post('/api/attempts', { attempts: [Q1, Q3] })).statusCode).toBe(200);
  vi.setSystemTime(setDay(2026, 12, 12));
  await reviewQuestion(rw, Q1.question, Q1.correct);
  vi.setSystemTime(setDay(2026, 12, 13));
  await reviewQuestion(rw, Q3.question, Q3.correct);
  await assertNoB(rw, topicId, figuresOn);
};

it('RECHECK: re-checking A+B+C as A+C then marking A and C for review on separate days never brings B back', { meta: { guards: ['R398.9'] } }, async () => {
  await runAllRefreshed();
});

it('RECHECK: re-checking A+B+C as A+C then marking A and C for review on separate days never brings B back with figures on', { meta: { guards: ['R398.16'] } }, async () => {
  await runAllRefreshed({ FIGURES_ENABLED: '1' }, true);
});

const photoImg = b64(jpeg(16, 16));
const parentImg = b64(jpeg(24, 24));
const wsPhoto = hashOf(photoImg).slice(0, 16);

const readAndSaveChoice = async (world: World, mode: 'upload' | 'remove') => {
  const readRes = await world.app.inject({ method: 'POST', url: '/api/read', payload: { image: photoImg, mime: 'image/jpeg' } });
  expect(readRes.statusCode).toBe(200);
  const { id } = readRes.json() as { id: string };
  expect((await world.app.inject({ method: 'POST', url: '/api/read/review', payload: { id, n: 1 } })).statusCode).toBe(200);
  const enRow = (await world.app.inject('/api/attempts')).json().rows[0] as { id: string };
  const res = mode === 'upload'
    ? await world.app.inject({ method: 'PUT', url: `/api/attempts/${enRow.id}/photo`, payload: { image: parentImg, mime: 'image/jpeg' } })
    : await world.app.inject({ method: 'DELETE', url: `/api/attempts/${enRow.id}/photo` });
  expect(res.statusCode).toBe(200);
  return world.db.prepare('SELECT file, origin FROM attempt_photos WHERE attempt_id = ?').get(enRow.id) as { file: string; origin: string };
};

const saveMathWithoutPunct = async (world: World) => {
  const saveRes = await world.app.inject({
    method: 'POST', url: '/api/attempts',
    payload: {
      attempts: [{
        source: 'homework', subject: 'math', skill: '加法', question: 'What is 1 + 2',
        student: '2', correct: '3', right: false, err: 'careless', worksheetId: wsPhoto,
      }],
    },
  });
  expect(saveRes.statusCode).toBe(200);
};

const runCrossSubjectCarry = async (mode: 'upload' | 'remove') => {
  vi.setSystemTime(setDay(2026, 12, 10));
  const world = await openPhotoWorld([enReadReply('What is 1 + 2？')]);
  try {
    writeTrace(world.dataDir, `${hashOf(photoImg)}.jpg`, jpeg(16, 16));
    const expected = await readAndSaveChoice(world, mode);
    vi.setSystemTime(setDay(2026, 12, 11));
    await saveMathWithoutPunct(world);
    const rows = (await world.app.inject('/api/attempts')).json().rows as { id: string; subject: string; photo?: { url: string } }[];
    const mathRow = rows.find((r) => r.subject === 'math')!;
    expect(world.db.prepare('SELECT file, origin FROM attempt_photos WHERE attempt_id = ?').get(mathRow.id)).toEqual(expected);
  } finally { await world.close(); }
};

it('SAME: English reading photo choice (upload and removal) carries to a later Math check missing the final ？', { meta: { guards: ['R398.10'] } }, async () => {
  await runCrossSubjectCarry('upload');
  await runCrossSubjectCarry('remove');
});
