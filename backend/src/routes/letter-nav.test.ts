import { expect, it } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { fakeVoice } from '../voice/fake-provider';
import { fakeProvider } from '../brain/fake';

const q = (sentence: string, answer: string) => ({ kind: 'fill', sentence, answer, options: [], meaning: '补全单词', prompt: '缺哪个字母？' });

type Server = Awaited<ReturnType<typeof buildServer>>;

// The lesson's voice socket, with what the tutor says.
const listen = async (app: Server, id: string) => {
  const said: string[] = [];
  const socket = await app.injectWS(`/ws/voice?reading=${id}&q=1&auto=1`, { headers: { host: 'localhost' } }, {
    onInit: (ws) => ws.on('message', (data, binary) => {
      const frame = binary ? undefined : JSON.parse(data.toString());
      if (frame?.type === 'botText') said.push(frame.text);
    }),
  });
  return { socket, said };
};

// The real voice route with an in-memory database: what it stores after these spoken turns.
const rowsAfter = async (sentence: string, answer: string, turns: readonly string[], silent: readonly string[] = []) => {
  const db = openDb(':memory:');
  const voice = fakeVoice();
  const sheet = { subject: 'english', questions: [q(sentence, answer), q('z _ o', 'o')] };
  const app = await buildServer({ db, config: testConfig({ TUTOR_FOLLOWUP_ENABLED: '1' }), pickBrain: () => ({ missing: 'X' }),
    brainFor: () => ({ provider: fakeProvider([JSON.stringify(sheet)]), effort: 'off' }), voice: () => voice.provider });
  const { id } = (await app.inject({ method: 'POST', url: '/api/read', payload: { image: 'synthetic' } })).json();
  const { socket, said } = await listen(app, id);
  for (const text of turns) {
    const before = said.length;
    voice.emit().userText?.(text, true);
    if (silent.includes(text)) await new Promise((done) => setTimeout(done, 100)); // left to the voice model
    else await expect.poll(() => said.length).toBeGreaterThan(before);
  }
  const rows = db.prepare('SELECT student FROM attempts WHERE is_right = 0').all();
  socket.terminate(); await app.close(); db.close();
  return { rows, last: said.at(-1), said };
};

it.each([[['the next']], [['bee', 'the next']]])('F03 route: %j on the blank for "next" stores no mistake', { meta: { guards: ['R233.173'], cases: [
  'F03 route: ["the next"] on the blank for "next" stores no mistake',
  'F03 route: ["bee","the next"] on the blank for "next" stores no mistake',
] } }, async (turns) => {
  const { rows, last } = await rowsAfter('Turn right at the n_xt street.', 'e', turns);
  expect(rows).toEqual([]);
  expect(last).toContain('Great job');
});

it.each([[['good-bye', 'yes']], [["it's good-bye"]]])('F03 route: %j stores no mistake', { meta: { guards: ['R233.174'], cases: [
  'F03 route: ["good-bye","yes"] stores no mistake', 'F03 route: ["it\'s good-bye"] stores no mistake',
] } }, async (turns) => {
  const { rows, said } = await rowsAfter('g o o d b _ e', 'y', turns);
  expect(rows).toEqual([]);
  expect(said[0]).toContain('Great job');
});

it('F03 route: "it\'s why" then yes on the blank for "happy" is praised and stores no mistake', { meta: { guards: ['R233.175'] } }, async () => {
  const { rows, said } = await rowsAfter('h a p p _', 'y', ['it\'s why', 'yes']);
  expect(rows).toEqual([]);
  expect(said.join(' ')).toContain('Great job');
});

it.each(['Oh, yes!', 'oh yeah', 'oh right', 'oh，对', 'oh okay'])('F03 route: "%s" agrees to the letter U and stores no mistake', { meta: { guards: ['R233.176'], cases: [
  'F03 route: "Oh, yes!" agrees to the letter U and stores no mistake',
  'F03 route: "oh yeah" agrees to the letter U and stores no mistake',
  'F03 route: "oh right" agrees to the letter U and stores no mistake',
  'F03 route: "oh，对" agrees to the letter U and stores no mistake',
  'F03 route: "oh okay" agrees to the letter U and stores no mistake',
] } }, async (reply) => {
  const { rows, said } = await rowsAfter('s o _ p', 'u', ['you', reply]);
  expect(rows).toEqual([]);
  expect(said.join(' ')).toContain('Great job');
});

it('F03 route: a first "oh yes" then yes stores no mistake', { meta: { guards: ['R233.177'] } }, async () => {
  const { rows, said } = await rowsAfter('s o _ p', 'u', ['oh yes', 'yes'], ['oh yes']);
  expect(rows).toEqual([]);
  expect(said.join(' ')).not.toContain('Do you mean');
});
