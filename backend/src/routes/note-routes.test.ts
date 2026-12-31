// F08: an explanation gets the notes of its own question only.
import { expect, it } from 'vitest';
import { done, setup } from './learning-support';

const know = { subject: 'math', state: 'learned' };
const make = { ...know, topic: '凑十法', note: '先凑成十' + '，再加剩下的'.repeat(60), pitfalls: '忘记剩下的' };
const take = { ...know, topic: '破十法', note: '先用十减' };
const data = (prompt: string) => JSON.parse(prompt.split('\n').at(-1)!);

it('maps each note to its own item and sends the whole note, not the skill in the item list', { meta: { guards: ['R235.1'] } }, async () => {
  const { db, provider, app, post } = await setup(['{"items":[]}']);
  const [first, id] = [(await post('/api/knowledge', make)).json().id, (await post('/api/knowledge', take)).json().id];
  await post('/api/explain', { subject: 'math', worksheetId: 'w', items: [
    { question: '8 + 5 =', student: '12', correct: '13', skill: '进位加法' },
    { question: '14 − 8 =', student: '', correct: '6' },
    { question: '1 元 = ( ) 角', student: '1', correct: '10' },
    { question: '8 + 5 =', student: '1', correct: '13', knowledgeId: id },
    { question: '14 − 8 =', student: '1', correct: '6', knowledgeId: first },
  ] });
  const { prompt } = provider.calls.at(-1)!; // the explanation; the calls before it pick notes
  const { records, items } = data(prompt);
  expect(items.map((x: { i: number; records: string[] }) => [x.i, x.records.map((k) => records[k][1])]))
    .toEqual([[0, ['凑十法']], [1, ['破十法']], [3, ['破十法']], [4, ['凑十法']]]);
  expect(prompt).toContain(make.note);
  expect(prompt).not.toContain('进位加法');
  expect(prompt).not.toContain('knowledgeId');
  await done(app, db);
});

it('puts no notes in the prompt of an unrelated question', { meta: { guards: ['R235.2'] } }, async () => {
  const { db, provider, app, post } = await setup(['{"items":[]}']);
  await post('/api/knowledge', make);
  await post('/api/explain', { subject: 'math', worksheetId: 'w', items: [{ question: '图中有几个三角形？', student: '1', correct: '3', skill: '认识图形' }] });
  expect(provider.calls.at(-1)!.prompt).not.toContain(make.note);
  expect(provider.calls.at(-1)!.prompt).toContain('不要说“我们学过”');
  await done(app, db);
});

const sum = (sentence: string, expr: string) => ({ sentence, meaning: '算一算。', prompt: '等于几？', options: [], answer: '', check: { kind: 'arith', expr } });
const page = { subject: 'math', points: [], questions: [sum('8 + 5 = ___', '8+5'), sum('14 − 8 = ___', '14-8')] };
const am = { subject: 'english', topic: 'am, is, are', state: 'learned', note: 'I am. He is.', pitfalls: '' };
const hasAnyNote = (text: string) => [make.note, take.note, am.note].some((n) => text.includes(n));

it('a photo question gets no notes', { meta: { guards: ['R241.1'] } }, async () => {
  const { db, provider, app, post } = await setup([JSON.stringify(page)]);
  for (const k of [make, { ...take, pitfalls: '' }, am]) await post('/api/knowledge', k);
  await post('/api/read', { image: 'photo', focus: '凑十法' });
  expect(hasAnyNote(provider.calls[0].prompt)).toBe(false);
  expect(provider.calls).toHaveLength(1);
  await done(app, db);
});

it('gives a photo reading none of twenty-one notes', { meta: { guards: ['R251.2'] } }, async () => {
  const { provider, app, db, post } = await setup([JSON.stringify(page)]);
  const numbered = Array.from({ length: 21 }, (_, n) => ({ ...make, topic: `方法${n}号` }));
  for (const k of numbered) await post('/api/knowledge', k);
  await post('/api/read', { image: 'photo' });
  const sent = (prompt: string) => numbered.filter((k) => prompt.includes(k.topic)).length;
  expect([sent(provider.calls[0].prompt), provider.calls.length]).toEqual([0, 1]);
  await done(app, db);
});
