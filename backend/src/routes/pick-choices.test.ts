// F08: the note pick and its keyword fallback see a question's printed choices; the 检查 explanation prompt does not.
import { resolveProfile } from '@tutor/shared';
import { expect, it } from 'vitest';
import { saveKnowledge } from '../memory/knowledge';
import { DEFAULT_SETTINGS } from '../settings/schema';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { fakeProvider } from '../brain/fake';
import { done, setup } from './learning-support';
import { voiceTools } from './voice';

const note = { subject: 'english', state: 'learned', topic: 'a and an', note: 'an apple, a book' };
const item = { question: 'This is ___ orange.', student: 'a', correct: 'an' };
const chosen = { ...item, options: ['a', 'an'] };
const NONE = '{"items":[{"i":0,"notes":[]}]}';
const explain = (post: Awaited<ReturnType<typeof setup>>['post'], items: object[]) =>
  post('/api/explain', { subject: 'english', worksheetId: 'w', items });
const asked = (prompt: string) => JSON.parse(prompt.match(/Question:\n(.*)\n/)![1])[0].question;

it('shows the picker the printed choices of an a/an question', { meta: { guards: ['R237.1'] } }, async () => {
  const { db, provider, app, post } = await setup([NONE, '{"items":[]}']);
  await post('/api/knowledge', note);
  expect((await explain(post, [chosen])).statusCode).toBe(200);
  expect(asked(provider.calls[0].prompt)).toBe('This is ___ orange. (a / an)');
  await done(app, db);
});

it('does not repeat choices the printed question already lists', async () => {
  const printed = [
    { ...chosen, question: 'This is ___ orange. (a / an)' },
    { ...chosen, question: 'This is ___ orange. （a／an）' },
    { ...item, question: '一（ ）小狗。只／棵／朵', options: ['只', '棵', '朵'] },
    { ...item, question: '( B ) are shelves. A. This B. These', options: ['This', 'These'] },
  ];
  const { db, provider, app, post } = await setup([...printed.map(() => NONE), '{"items":[]}']);
  await post('/api/knowledge', note);
  await explain(post, printed);
  expect(provider.calls.slice(0, -1).map((c) => asked(c.prompt))).toEqual(printed.map((p) => p.question));
  await done(app, db);
});

it('still adds choices whose words only appear apart in the sentence', async () => {
  const { db, provider, app, post } = await setup([NONE, '{"items":[]}']);
  await post('/api/knowledge', note);
  await explain(post, [{ ...chosen, question: 'I see a cat and an ant. This is ___ egg.' }]);
  expect(asked(provider.calls[0].prompt)).toBe('I see a cat and an ant. This is ___ egg. (a / an)');
  await done(app, db);
});

it('gives the keyword fallback the choices too', async () => {
  const { db, provider, app, post } = await setup([new Error('down') as never, '{"items":[]}']);
  await post('/api/knowledge', note);
  await explain(post, [chosen]);
  expect(provider.calls.at(-1)!.prompt).toContain(note.note);
  await done(app, db);
});

it('leaves the 检查 explanation prompt as it was', async () => {
  const { db, provider, app, post } = await setup(['{"items":[]}']);
  await explain(post, [item]);
  await explain(post, [chosen]);
  expect(provider.calls[1].prompt).toBe(provider.calls[0].prompt);
  await done(app, db);
});

it('takes at most ten choices', async () => {
  const { db, app, post } = await setup(['{"items":[]}']);
  expect((await explain(post, [{ ...item, options: Array(11).fill('a') }])).statusCode).toBe(400);
  await done(app, db);
});

it('shows the picker the choices on voice homework, and leaves them in its explanation', async () => {
  const db = openDb(':memory:');
  const provider = fakeProvider([NONE, '{"items":[]}']);
  saveKnowledge(db, { subject: 'english', topic: note.topic, note: note.note, state: 'learned' }, false, 1);
  const deps = { db, config: testConfig({}), figures: { save: () => () => {} }, brainFor: () => ({ provider, effort: 'off' }) };
  await voiceTools(deps as never, DEFAULT_SETTINGS, resolveProfile()).explain!('english', [chosen], 'w');
  expect(asked(provider.calls[0].prompt)).toBe('This is ___ orange. (a / an)');
  expect(provider.calls[1].prompt).toContain('"options":["a","an"]');
  db.close();
});
