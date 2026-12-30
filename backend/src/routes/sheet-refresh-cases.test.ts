import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { listKnowledge } from '../memory/knowledge';
import { linkedMistakes } from '../memory/links';
import { Q1, Q2, Q3, openRefreshWorld, readReply, reviewQuestion, rowsOf, setDay, summaryOf, type RefreshWorld } from './sheet-refresh-helpers';

let w: RefreshWorld | undefined;
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); });
afterEach(async () => { await w?.close(); w = undefined; vi.useRealTimers(); });

const checkThenRefresh = async (env: Record<string, string> = {}) => {
  vi.setSystemTime(setDay(2026, 12, 10));
  const world = await openRefreshWorld([readReply([{ sentence: Q1.question, answer: Q1.correct }])], env);
  await world.post('/api/attempts', { attempts: [Q1, Q2, Q3] });
  vi.setSystemTime(setDay(2026, 12, 11));
  await reviewQuestion(world, Q1.question, Q1.correct);
  return world;
};

const addSameTextAndCheckViews = async (world: RefreshWorld, topicId: number) => {
  const addedRes = await world.post('/api/attempts/added', {
    id: '11111111-1111-4111-8111-111111111111', kind: 'wrong', subject: 'math', day: '2026-12-12',
    question: Q1.question, student: '12', correct: '13', err: 'careless', topics: [topicId],
  });
  expect(addedRes.statusCode).toBe(200);
  expect((await rowsOf(world)).total).toBe(4);
  expect((await rowsOf(world, { source: 'homework', size: '2', page: '1' })).rows).toHaveLength(2);
  expect((await rowsOf(world, { source: 'homework', size: '2', page: '2' })).rows).toHaveLength(1);
  expect((await rowsOf(world, { from: '2026-12-10', to: '2026-12-10' })).total).toBe(2);
  expect((await rowsOf(world, { from: '2026-12-11', to: '2026-12-11' })).total).toBe(1);
  expect((await summaryOf(world)).total).toBe(4);
  expect(world.learnerSummary().total).toBe(4);
};

const checkEditDeleteAndFigures = async (world: RefreshWorld) => {
  const q2Row = (await rowsOf(world)).rows.find((r) => r.question === Q2.question)!;
  const patched = await world.patch(`/api/attempts/${q2Row.id}`, {
    subject: 'chinese', skill: '识字', question: '9 + 4 = (edited)', student: '13', correct: '13', right: true, err: '', day: '2026-12-09',
  });
  expect(patched.statusCode).toBe(200);
  expect((await rowsOf(world)).total).toBe(4);
  const q1Row = (await rowsOf(world)).rows.find((r) => r.source === 'homework' && r.question === Q1.question)!;
  expect((await world.post('/api/attempts/delete', { ids: [q1Row.id] })).statusCode).toBe(200);
  expect((await rowsOf(world)).total).toBe(3);
  const wFig = await checkThenRefresh({ FIGURES_ENABLED: '1' });
  try {
    expect([(await rowsOf(wFig)).total, (await summaryOf(wFig)).total]).toEqual([3, 3]);
  } finally { await wFig.close(); }
};

it('SHEET: refreshed sheets stay accurate with edits, deletes, figures on/off, added questions, filters, pages, topics and voice summary', { meta: { guards: ['R398.4'] } }, async () => {
  w = await checkThenRefresh();
  const topicRes = await w.post('/api/knowledge', { subject: 'math', state: 'learned', topic: '加法' });
  expect(topicRes.statusCode).toBe(200);
  const topicId = (topicRes.json() as { id: number }).id;
  await addSameTextAndCheckViews(w, topicId);
  const topics = (await w.get(`/api/knowledge?id=${topicId}`)).json() as { entries: { stats: { total: number; wrong: number } }[] };
  expect(topics.entries[0].stats).toMatchObject({ total: 3, wrong: 2 });
  // Automatic practice (useMistakes -> linkedMistakes) also sees the sheet's wrong rows after refresh.
  expect(linkedMistakes(w.db, w.figures, listKnowledge(w.db)).map((m) => m.question)).toEqual([Q1.question, Q1.question]);
  await checkEditDeleteAndFigures(w);
});

const sameSummary = (knowledgeId?: number) => ({
  total: 2, accuracy: 1, days14: 1, weakest: '加法',
  bySkill: [{ knowledgeId, skill: '加法', subject: 'math', n: 2, ok: 2, p: 1 }],
  historySkills: ['加法'], errors: [], recentMistakes: [], reviewFirst: [],
});

it('SAME: data without refreshes keeps every summary figure, history row and topic count identical', { meta: { guards: ['R398.5'] } }, async () => {
  vi.setSystemTime(setDay(2026, 12, 10));
  w = await openRefreshWorld();
  const topicId = ((await w.post('/api/knowledge', { subject: 'math', state: 'learned', topic: '加法' })).json() as { id: number }).id;
  await w.post('/api/attempts', { attempts: [Q1, Q2, Q3] });
  vi.setSystemTime(setDay(2026, 12, 11));
  await w.post('/api/attempts', { attempts: [{ ...Q1, student: '13', right: true, err: '' }, Q2] });
  const list = await rowsOf(w);
  const topics = (await w.get(`/api/knowledge?id=${topicId}`)).json() as { entries: { stats: { total: number; wrong: number } }[] };
  expect(list.total).toBe(2);
  expect(list.rows.every((r) => r.day === '2026-12-11')).toBe(true);
  expect(await summaryOf(w)).toEqual(sameSummary(topicId));
  expect(topics.entries[0].stats).toEqual({ total: 2, wrong: 0, recent: [] });
  expect(w.learnerSummary()).toEqual(sameSummary());
});
