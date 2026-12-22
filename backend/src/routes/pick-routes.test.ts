// F08: /api/explain and voice homework explanations use one note pick call, then the explanation call.
import { expect, it } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { saveKnowledge } from '../memory/knowledge';
import { DEFAULT_SETTINGS } from '../settings/schema';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { recentUsage } from '../usage/ledger';
import { done, setup } from './learning-support';
import { voiceTools } from './voice';

const know = { subject: 'math', state: 'learned' };
const make = { ...know, topic: '凑十法', note: '先凑成十' };
const clock = { ...know, topic: '认识钟表', note: '分针指十二是几时' };
const word = { question: '9 条鱼和 6 条鱼，一共几条？', student: '1', correct: '15', skill: '解决问题' };
const sum = { question: '8 + 5 =', student: '12', correct: '13' };
const picks = (...notes: number[][]) => JSON.stringify({ items: notes.map((n, i) => ({ i, notes: n })) });
const explain = (post: Awaited<ReturnType<typeof setup>>['post'], items: object[]) =>
  post('/api/explain', { subject: 'math', worksheetId: 'w', items });
const records = (prompt: string) => Object.values<string[]>(JSON.parse(prompt.split('\n').at(-1)!).records).map((r) => r[1]);

it('a word problem sharing no words with its method note gets the note the model picked', async () => {
  const { db, provider, app, post } = await setup([picks([1], []), '{"items":[]}']);
  await post('/api/knowledge', make);
  await post('/api/knowledge', clock);
  expect((await explain(post, [word, sum])).statusCode).toBe(200);
  expect(provider.calls).toHaveLength(2);
  expect(provider.calls[0].prompt).toContain('认识钟表');
  expect(provider.calls[0].prompt).not.toMatch(/先凑成十|分针指十二|"student"|"correct"/);
  expect(records(provider.calls[1].prompt)).toEqual(['凑十法']);
  expect(recentUsage(db, 5).map((r) => [r.purpose, r.ref]).sort()).toEqual([['explain', 'w'], ['note-pick', 'w']]);
  await done(app, db);
});

it('falls back to the keyword search and still explains when the pick fails', async () => {
  const { db, provider, app, post } = await setup(['nope', 'nope', '{"items":[{"i":0,"explain_zh":"好"}]}']);
  await post('/api/knowledge', make);
  const res = await explain(post, [sum]);
  expect(res.json().items[0]).toEqual({ explain_zh: '好' });
  expect(provider.calls).toHaveLength(3);
  expect(records(provider.calls[2].prompt)).toEqual(['凑十法']);
  await done(app, db);
});

it('makes no pick call without notes or when every item is linked', async () => {
  const { db, provider, app, post } = await setup(['{"items":[]}']);
  await explain(post, [sum]);
  const id = (await post('/api/knowledge', make)).json().id;
  await explain(post, [{ ...word, knowledgeId: id }]);
  expect(provider.calls).toHaveLength(2);
  await done(app, db);
});

it('picks once for voice homework explanations too', async () => {
  const db = openDb(':memory:');
  const provider = fakeProvider([picks([1]), '{"items":[]}']);
  saveKnowledge(db, { subject: 'math', topic: '凑十法', note: '先凑成十', state: 'learned' }, false, 1);
  const deps = { db, config: testConfig({}), figures: { save: () => () => {} }, brainFor: () => ({ provider, effort: 'off' }) };
  await voiceTools(deps as never, DEFAULT_SETTINGS).explain!('math', [word], 'w');
  expect(provider.calls).toHaveLength(2);
  expect(provider.calls[1].prompt).toContain('先凑成十');
  db.close();
});
