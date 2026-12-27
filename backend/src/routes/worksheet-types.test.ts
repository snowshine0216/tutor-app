import { afterEach, beforeEach, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { listKnowledge, saveKnowledge } from '../memory/knowledge';
import { fakeProvider } from '../brain/fake';

const requirements = '1. no more Chinese 2. include 1) filling blanks 2) dialogue 3) Reading 4) spelling';
const item = (level: number, q_en: string, answer: string, choices: string[] = []) => ({ level, q_zh: '', q_en, answer, choices, check: { kind: 'none' }, hint_zh: '', hint_en: 'Read it slowly.' });
const meals = [
  item(1, 'I eat breakfast in the ___.', 'morning', ['morning', 'noon', 'evening']),
  item(2, 'A: When do you eat lunch?\nB: I eat it at noon.\nWhen is lunch?', 'at noon'),
  item(3, 'Tom eats lunch at noon. He eats dinner in the evening.\nWhat does Tom eat at noon?', 'lunch'),
  item(4, 'Write the missing letter: d _ n n e r', 'i'),
];
// No blank to fill anywhere: this topic alone lacks one requested type.
const homes = [
  item(1, 'A: Where do you live?\nB: I live in China.\nWhere does B live?', 'China'),
  item(2, 'Ben is from China. He lives in the UK now.\nWhere does Ben live now?', 'the UK', ['the UK', 'China', 'Japan']),
  item(3, 'Write the missing letter: h _ m e', 'o'),
  item(4, 'A: Do you live in a big city?\nB: No, a small one.\nIs the city big?', 'No'),
];

const state: { app?: FastifyInstance; db: ReturnType<typeof openDb> } = { db: openDb(':memory:') };
beforeEach(() => { state.db = openDb(':memory:'); });
afterEach(async () => { await state.app?.close(); state.db.close(); });

const post = async (batches: object[][]) => {
  const provider = fakeProvider(batches.map((items) => JSON.stringify({ items })));
  ['Meals', 'Homes'].forEach((topic) => saveKnowledge(state.db, { subject: 'english', topic, note: '', state: 'learned' }, false, 1));
  state.app = await buildServer({ db: state.db, config: testConfig({}), pickBrain: () => ({ missing: 'X' }), brainFor: () => ({ provider, effort: 'off' }) });
  const knowledgeIds = ['Meals', 'Homes'].map((topic) => listKnowledge(state.db).find((k) => k.topic === topic)!.id);
  const res = await state.app.inject({ method: 'POST', url: '/api/practice', payload: { subject: 'english', skill: '知识库综合练习', knowledgeIds, count: 8, requirements } });
  return { res, provider, knowledgeIds };
};

it('T144: 练一练 returns the whole two-topic sheet when only one topic has a fill-blank question', { meta: { guards: ['R361.2'] } }, async () => {
  const { res, provider, knowledgeIds } = await post([meals, homes]);
  expect([res.statusCode, provider.calls.length]).toEqual([200, 2]);
  expect(res.json().items.map((it: { knowledgeId: number }) => it.knowledgeId)).toEqual(knowledgeIds.flatMap((id) => [id, id, id, id]));
});

it('T144: 练一练 repairs once, then says which type is missing when no topic has it', { meta: { guards: ['R361.3'] } }, async () => {
  const noBlank = meals.map((it, k) => (k ? it : item(1, 'Which meal comes first?', 'breakfast')));
  const { res, provider } = await post([noBlank, homes, homes]);
  expect([res.statusCode, provider.calls.length]).toEqual([422, 3]);
  expect(res.json()).toMatchObject({ code: 'no_items', message: expect.stringContaining('fill-blank') });
});
