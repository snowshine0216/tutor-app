// F08: an explanation gets the notes of its own question only.
import { expect, it } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { saveKnowledge } from '../memory/knowledge';
import { DEFAULT_SETTINGS } from '../settings/schema';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { done, listen, setup } from './learning-support';
import { voiceTools } from './voice';

const know = { subject: 'math', state: 'learned' };
const make = { ...know, topic: '凑十法', note: '先凑成十' + '，再加剩下的'.repeat(60), pitfalls: '忘记剩下的' };
const take = { ...know, topic: '破十法', note: '先用十减' };
const data = (prompt: string) => JSON.parse(prompt.split('\n').at(-1)!);

it('maps each note to its own item and sends the whole note, not the skill in the item list', async () => {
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

it('puts no notes in the prompt of an unrelated question', async () => {
  const { db, provider, app, post } = await setup(['{"items":[]}']);
  await post('/api/knowledge', make);
  await post('/api/explain', { subject: 'math', worksheetId: 'w', items: [{ question: '图中有几个三角形？', student: '1', correct: '3', skill: '认识图形' }] });
  expect(provider.calls.at(-1)!.prompt).not.toContain(make.note);
  expect(provider.calls.at(-1)!.prompt).toContain('不要说“我们学过”');
  await done(app, db);
});

const sum = (sentence: string, expr: string) => ({ sentence, meaning: '算一算。', prompt: '等于几？', options: [], answer: '', check: { kind: 'arith', expr } });
const page = { subject: 'math', points: [], questions: [sum('8 + 5 = ___', '8+5'), sum('14 − 8 = ___', '14-8')] };

it('reads a photo without notes, follows the question on screen and refreshes the voice notes on focus', async () => {
  const { db, provider, app, post, voice } = await setup([JSON.stringify(page), '{"reply":"先想什么？"}', '{"reply":"先想什么？"}']);
  await post('/api/knowledge', make);
  await post('/api/knowledge', take);
  const { id } = (await post('/api/read', { image: 'photo', focus: '凑十法' })).json();
  expect(provider.calls[0].prompt).not.toContain('先凑成十');
  await post('/api/read/ask', { id, n: 2, question: '怎么做这道题？凑十法' });
  await post('/api/read/ask', { id, n: 1, question: '怎么做' });
  const notes = provider.calls.slice(1).map((c) => ['先凑成十', '先用十减'].map((t) => c.prompt.includes(t)));
  expect(notes).toEqual([[false, true], [true, false]]); // the question on screen decides, not her words
  const { socket } = await listen(app, `/ws/voice?reading=${id}&q=1`);
  try {
    expect(voice.opened[0].instructions).toContain('先凑成十');
    expect(voice.opened[0].instructions).not.toContain('先用十减');
    socket.send(JSON.stringify({ type: 'focus', n: 2 }));
    await expect.poll(() => voice.updates.at(-1) ?? '').toContain('先用十减');
    expect(voice.updates.at(-1)).not.toContain('先凑成十');
  } finally { socket.terminate(); await done(app, db); }
});

it('uses her words only together with the question, and only when the question alone finds nothing', async () => {
  const bare = { ...page, subject: 'math', questions: [{ ...sum('看图回答。', '1+1'), check: { kind: 'none' } }] };
  const { db, provider, app, post } = await setup([JSON.stringify(bare), '{"reply":"你想先看哪里？"}', '{"reply":"你想先看哪里？"}']);
  await post('/api/knowledge', make);
  const { id } = (await post('/api/read', { image: 'photo' })).json();
  await post('/api/read/ask', { id, question: '凑十法是什么？怎么做' });
  expect(provider.calls[1].prompt).toContain('先凑成十');
  await done(app, db);
});

it('passes each item’s skill on voice homework', async () => {
  const db = openDb(':memory:');
  const provider = fakeProvider(['{"items":[]}', '{"items":[]}']);
  saveKnowledge(db, { subject: 'math', topic: '认识图形', note: '数一数有几条边', state: 'learned' }, false, 1);
  const deps = { db, config: testConfig({}), figures: { save: () => () => {} }, brainFor: () => ({ provider, effort: 'off' }) };
  const { explain } = voiceTools(deps as never, DEFAULT_SETTINGS);
  const item = { question: '这是什么？', student: '', correct: '长方形' };
  await explain!('math', [item], 'w');
  await explain!('math', [{ ...item, skill: '认识图形' }], 'w');
  const explained = provider.calls.filter((c) => c.prompt.includes('"student"')); // not the note picks
  expect(explained.map((c) => c.prompt.includes('数一数有几条边'))).toEqual([false, true]);
  db.close();
});
