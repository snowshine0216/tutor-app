import { expect, it } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { fakeVoice } from '../voice/fake-provider';
import { fakeProvider } from '../brain/fake';

const sheetOf = (sentence: string, answer: string) => ({ subject: 'english', questions: [
  { kind: 'fill', sentence, answer, options: [], meaning: '补全单词', prompt: '缺哪个字母？' },
] });
const soup = sheetOf('Write the missing letter. s o _ p', 'u');

type Server = Awaited<ReturnType<typeof buildServer>>;

// Opens the lesson's voice socket and collects what the tutor says.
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

const setup = async (sheet = soup) => {
  const db = openDb(':memory:');
  const voice = fakeVoice();
  const app = await buildServer({ db, config: testConfig({ TUTOR_FOLLOWUP_ENABLED: '1' }), pickBrain: () => ({ missing: 'X' }),
    brainFor: () => ({ provider: fakeProvider([JSON.stringify(sheet)]), effort: 'off' }), voice: () => voice.provider });
  const { id } = (await app.inject({ method: 'POST', url: '/api/read', payload: { image: 'synthetic' } })).json();
  const { socket, said } = await listen(app, id);
  const say = async (text: string) => {
    const before = said.length;
    voice.emit().userText?.(text, true);
    await expect.poll(() => said.length).toBeGreaterThan(before);
    return said.at(-1);
  };
  const count = (table: string) => db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE is_right = 0`).get();
  return { say, db, count, close: async () => { socket.terminate(); await app.close(); db.close(); } };
};

it('F03 route: "you" then "yes" on s o _ p saves no mistake and speaks praise', { meta: { guards: ['R233.10'] } }, async () => {
  const s = await setup();
  try {
    expect(await s.say('you')).toBe('The blank is the letter "U". Right?');
    expect(s.db.prepare('SELECT * FROM attempts').all()).toEqual([]);
    expect(await s.say('yes')).toContain('Great job, "u" is right!');
    expect(s.count('attempts')).toEqual({ n: 0 });
  } finally { await s.close(); }
});

// A correct first answer stores no row; the wrong-letter control shows that a real miss does, as the letter.
it.each([
  ['No, P.', 'Great job, "p" is right!', []],
  ['No, A.', 'The blank is the letter "A". Right?', []],
])('F03 route: %s after "bee" grades only the letter she corrected to', { meta: { guards: ['R233.21'], cases: ['F03 route: No, P. after "bee" grades only the letter she corrected to', 'F03 route: No, A. after "bee" grades only the letter she corrected to'] } }, async (reply, spoken, expected) => {
  const s = await setup(sheetOf('Write the missing letter. _ i g', 'p'));
  const rows = () => s.db.prepare('SELECT student, is_right FROM attempts').all();
  try {
    expect(await s.say('bee')).toBe('The blank is the letter "B". Right?');
    expect(await s.say(reply)).toContain(spoken);
    expect(rows()).toEqual(expected);
    await s.say('yes');
    expect(rows()).toEqual(reply === 'No, A.' ? [{ student: 'a', is_right: 0 }] : expected);
  } finally { await s.close(); }
});

it.each(['um, you', 'You, you.', 'oh, you', 'I said you'])('F03 route: first turn %s then yes saves no mistake', { meta: { guards: ['R233.26'], cases: ['F03 route: first turn um, you then yes saves no mistake', 'F03 route: first turn You, you. then yes saves no mistake', 'F03 route: first turn oh, you then yes saves no mistake', 'F03 route: first turn I said you then yes saves no mistake'] } }, async (heard) => {
  const s = await setup();
  try {
    expect(await s.say(heard)).toBe('The blank is the letter "U". Right?');
    expect(await s.say('yes')).toContain('Great job, "u" is right!');
    expect(s.count('attempts')).toEqual({ n: 0 });
  } finally { await s.close(); }
});

it('F03 route: unknown replies to the open question write no attempt and ask again', { meta: { guards: ['R233.36'] } }, async () => {
  const s = await setup();
  try {
    await s.say('you');
    expect(await s.say('um')).toBe('The blank is the letter "U". Right?');
    expect(await s.say('thank you')).toBe('Tell me like this: the blank is Z. Which letter goes in the blank?');
    await s.say('you');
    expect(await s.say('下一题吧')).toBe('Tell me like this: the blank is Z. Which letter goes in the blank?');
    await s.say('you');
    expect(await s.say('没错')).toContain('Great job, "u" is right!');
    expect(await s.say('yes')).toBe('You already finished all the questions! Great work!');
    expect(s.db.prepare('SELECT * FROM attempts').all()).toEqual([]);
  } finally { await s.close(); }
});

it('F03 route: "go next" on the only question writes no attempt', { meta: { guards: ['R233.37'] } }, async () => {
  const s = await setup();
  try {
    await s.say('you');
    expect(await s.say('go next')).toBe('That was the last question!');
    expect(s.db.prepare('SELECT * FROM attempts').all()).toEqual([]);
  } finally { await s.close(); }
});

it.each(['maybe you', 'no, you'])('F03 route: "maybe you" writes no attempt; "no, you" asks about U (%s)', { meta: { guards: ['R233.44'], cases: ['F03 route: "maybe you" writes no attempt; "no, you" asks about U (maybe you)', 'F03 route: "maybe you" writes no attempt; "no, you" asks about U (no, you)'] } }, async (heard) => {
  const s = await setup();
  try {
    expect(await s.say(heard)).toBe(heard === 'no, you' ? 'The blank is the letter "U". Right?' : 'Tell me like this: the blank is Z. Which letter goes in the blank?');
    expect(await s.say('yes')).toBe(heard === 'no, you' ? 'Great job, "u" is right! You finished all the questions!' : '可以这样说：空格里填 Z。你觉得空格里填哪个字母？');
    expect(s.db.prepare('SELECT * FROM attempts').all()).toEqual([]);
  } finally { await s.close(); }
});

const apple = sheetOf('Write the missing letters. a _ _ l e', 'pp');

it('F03 route: "pea" on a two-letter blank asks for the letters, and "P P" is right', { meta: { guards: ['R233.54'] } }, async () => {
  const s = await setup(apple);
  try {
    expect(await s.say('pea')).toBe('Tell me like this: the first blank is Z. What is the first missing letter?');
    expect(await s.say('P P')).toContain('Great job');
    expect(s.count('attempts')).toEqual({ n: 0 });
  } finally { await s.close(); }
});

it('F03 route: "pea pea" then "yes" on a two-letter blank saves no mistake', { meta: { guards: ['R233.55'] } }, async () => {
  const s = await setup(apple);
  try {
    expect(await s.say('pea pea')).toBe('The blanks are the letters "P, P". Right?');
    expect(await s.say('yes')).toContain('Great job');
    expect(s.db.prepare('SELECT * FROM attempts').all()).toEqual([]);
  } finally { await s.close(); }
});

it.each(['No, B.', 'No b', '不，B', '不是，B'])('F03 route: %s refuses the letter and writes no attempt', { meta: { guards: ['R233.64'], cases: ['F03 route: No, B. refuses the letter and writes no attempt', 'F03 route: No b refuses the letter and writes no attempt', 'F03 route: 不，B refuses the letter and writes no attempt', 'F03 route: 不是，B refuses the letter and writes no attempt'] } }, async (reply) => {
  const s = await setup(sheetOf('Write the missing letter. _ i g', 'p'));
  try {
    await s.say('bee');
    expect(await s.say(reply)).toBe('Okay. Which letter goes in the blank?');
    expect(await s.say('yes')).toBe('Tell me like this: the blank is Z. Which letter goes in the blank?');
    expect(s.db.prepare('SELECT * FROM attempts').all()).toEqual([]);
  } finally { await s.close(); }
});

it.each(['好的，it\'s you。', '我说 it\'s you。', '没错，it\'s you。'])(
  'F03 route: the mixed reply %s asks about U and yes writes no attempt', { meta: { guards: ['R233.72'], cases: ['F03 route: the mixed reply 好的，it\'s you。 asks about U and yes writes no attempt', 'F03 route: the mixed reply 我说 it\'s you。 asks about U and yes writes no attempt', 'F03 route: the mixed reply 没错，it\'s you。 asks about U and yes writes no attempt'] } }, async (heard) => {
    const s = await setup();
    try {
      expect(await s.say(heard)).toBe('The blank is the letter "U". Right?');
      expect(await s.say('yes')).toContain('Great job, "u" is right!');
      expect(s.db.prepare('SELECT * FROM attempts').all()).toEqual([]);
    } finally { await s.close(); }
  });

it.each(['我说 a U。', '我说 it\'s soup。'])('F03 route: the mixed reply %s is right and writes no attempt', { meta: { guards: ['R233.73'], cases: ['F03 route: the mixed reply 我说 a U。 is right and writes no attempt', 'F03 route: the mixed reply 我说 it\'s soup。 is right and writes no attempt'] } }, async (heard) => {
  const s = await setup();
  try {
    expect(await s.say(heard)).toContain('Great job');
    expect(s.db.prepare('SELECT * FROM attempts').all()).toEqual([]);
  } finally { await s.close(); }
});

it('F03 route: a mixed reply to the open question asks about the new letter, not the old one', { meta: { guards: ['R233.80'] } }, async () => {
  const s = await setup();
  try {
    expect(await s.say('bee')).toBe('The blank is the letter "B". Right?');
    expect(await s.say('我说 it\'s you。')).toBe('The blank is the letter "U". Right?');
    expect(await s.say('yes')).toContain('Great job, "u" is right!');
    expect(s.db.prepare('SELECT * FROM attempts').all()).toEqual([]);
  } finally { await s.close(); }
});

it('F03 route: "um, a p p l e" then yes writes no attempt', { meta: { guards: ['R233.87'] } }, async () => {
  const s = await setup(sheetOf('Write the missing letters. a _ _ l e', 'apple'));
  try {
    expect(await s.say('um, a p p l e')).toContain('Great job');
    expect(await s.say('yes')).toBeDefined();
    expect(s.db.prepare('SELECT * FROM attempts').all()).toEqual([]);
  } finally { await s.close(); }
});

it('F03 route: a question about the open letter saves nothing, and naming another letter drops it', { meta: { guards: ['R233.104'] } }, async () => {
  const s = await setup(sheetOf('Write the missing letter. _ i g', 'p'));
  try {
    await s.say('bee');
    expect(await s.say('什么是 B')).toBe('Tell me like this: the blank is Z. Which letter goes in the blank?');
    expect(await s.say('P，pig 的 P。')).toMatch(/Great job, "p" is right!/);
    expect(await s.say('yes')).toMatch(/already finished/i);
    expect(s.db.prepare('SELECT * FROM attempts').all()).toEqual([]);
  } finally { await s.close(); }
});
