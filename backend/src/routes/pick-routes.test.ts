// F08: /api/explain and voice homework explanations make one note pick call per question, then the explanation call.
import { resolveProfile } from '@tutor/shared';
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
const long = { ...make, note: `${'讲'.repeat(120)}后面的内容`, pitfalls: '忘记剩下的' };
const clock = { ...know, topic: '认识钟表', note: '分针指十二是几时' };
const word = { question: '9 条鱼和 6 条鱼，一共几条？', student: '1', correct: '15', skill: '解决问题' };
const sum = { question: '8 + 5 =', student: '12', correct: '13' };
const picks = (...notes: number[][]) => JSON.stringify({ items: notes.map((n, i) => ({ i, notes: n })) });
const explain = (post: Awaited<ReturnType<typeof setup>>['post'], items: object[]) =>
  post('/api/explain', { subject: 'math', worksheetId: 'w', items });
const data = (prompt: string) => JSON.parse(prompt.split('\n').at(-1)!) as { records: Record<string, string[]>; items: Array<{ i: number; records?: string[] }> };
const records = (prompt: string) => Object.values(data(prompt).records).map((r) => r[1]);
/** Which note titles the explanation prompt gives to which item (an item with none is not listed). */
const titles = (prompt: string) => {
  const { records: notes, items } = data(prompt);
  return items.map((item) => [item.i, (item.records ?? []).map((key) => notes[key][1])]);
};

it('a word problem sharing no words with its method note gets the note the model picked', { meta: { guards: ['R236.1', 'R238.1'] } }, async () => {
  const { db, provider, app, post } = await setup([picks([1]), picks([]), '{"items":[]}']);
  await post('/api/knowledge', long);
  await post('/api/knowledge', clock);
  expect((await explain(post, [word, sum])).statusCode).toBe(200);
  expect(provider.calls).toHaveLength(3);
  for (const { prompt } of provider.calls.slice(0, 2)) {
    expect(prompt).toContain('认识钟表');
    expect(prompt).toContain('分针指十二是几时');
    expect(prompt).toContain('讲'.repeat(120)); // only the first 120 characters, never 易错点 or the rest
    expect(prompt).not.toMatch(/后面的内容|忘记剩下的|"student"|"correct"/);
  }
  expect(titles(provider.calls[2].prompt)).toEqual([[0, ['凑十法']]]); // on the first question, not the second
  expect(recentUsage(db, 5).map((r) => r.purpose).sort()).toEqual(['explain', 'note-pick', 'note-pick']);
  await done(app, db);
});

it('falls back to the keyword search and still explains when the pick fails', async () => {
  const { db, provider, app, post } = await setup(['nope', '{"items":[{"i":0,"explain_zh":"好"}]}']);
  await post('/api/knowledge', make);
  const res = await explain(post, [sum]);
  expect(res.json().items[0]).toEqual({ explain_zh: '好' });
  expect(provider.calls).toHaveLength(2); // the unreadable pick is not asked again
  expect(records(provider.calls[1].prompt)).toEqual(['凑十法']);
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

it('picks once for voice homework explanations too', { meta: { guards: ['R251.1'] } }, async () => {
  const db = openDb(':memory:');
  const provider = fakeProvider([picks([1]), '{"items":[]}']);
  saveKnowledge(db, { subject: 'math', topic: '凑十法', note: '先凑成十', state: 'learned' }, false, 1);
  saveKnowledge(db, { subject: 'math', topic: '认识钟表', note: '分针指十二是几时', state: 'learned' }, false, 2);
  const deps = { db, config: testConfig({}), figures: { save: () => () => {} }, brainFor: () => ({ provider, effort: 'off' }) };
  await voiceTools(deps as never, DEFAULT_SETTINGS, resolveProfile()).explain!('math', [word], 'w');
  expect(provider.calls).toHaveLength(2);
  expect(titles(provider.calls[1].prompt)).toEqual([[0, ['凑十法']]]); // the picked note alone
  db.close();
});
