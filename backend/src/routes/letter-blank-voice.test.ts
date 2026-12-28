import { describe, expect, it } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { fakeVoice } from '../voice/fake-provider';

const sheet = (sentence: string, answer: string, evidence?: string) => ({
  subject: 'english',
  questions: [[sentence, answer], ['z _ o', 'o']].map(([s, a]) => ({
    kind: 'fill',
    sentence: s,
    answer: a,
    ...(s === sentence && evidence ? { evidence } : {}),
    options: [],
    meaning: '补全单词',
    prompt: '缺哪个字母？',
  })),
});

const start = async (sentence: string, key: string, evidence?: string) => {
  const db = openDb(':memory:');
  const voice = fakeVoice();
  const app = await buildServer({
    db,
    config: testConfig({ TUTOR_FOLLOWUP_ENABLED: '1' }),
    pickBrain: () => ({ missing: 'X' }),
    brainFor: () => ({ provider: fakeProvider([JSON.stringify(sheet(sentence, key, evidence))]), effort: 'off' }),
    voice: () => voice.provider,
  });
  const { id } = (await app.inject({ method: 'POST', url: '/api/read', payload: { image: 'synthetic' } })).json();
  return { app, db, voice, id };
};

const openVoice = async (started: Awaited<ReturnType<typeof start>>, spoken: string[]) =>
  started.app.injectWS(`/ws/voice?reading=${started.id}&q=1&auto=1`, { headers: { host: 'localhost' } }, {
    onInit: (ws) => ws.on('message', (data, binary) => {
      const frame = binary ? undefined : JSON.parse(data.toString());
      if (frame?.type === 'botText') spoken.push(frame.text);
    }),
  });

const talk = async (started: Awaited<ReturnType<typeof start>>) => {
  const spoken: string[] = [];
  const socket = await openVoice(started, spoken);
  const turn = async (text: string) => {
    const before = spoken.length;
    started.voice.emit().userText?.(text, true);
    await expect.poll(() => spoken.length).toBeGreaterThan(before);
    return spoken.at(-1);
  };
  const attempts = () => started.db.prepare('SELECT student, is_right FROM attempts').all();
  const close = async () => { socket.terminate(); await started.app.close(); started.db.close(); };
  return { turn, attempts, close };
};

describe('T112: letter blank confirmation on the real /ws/voice route', () => {
  it('records "cat" on `It is a c _ t.` right at once', { meta: { guards: ['R271.7'] } }, async () => {
    const s = await talk(await start('It is a c _ t.', 'a', 'cat'));
    const reply = await s.turn('cat');
    expect(reply).toMatch(/right/i);
    expect(s.attempts()).toEqual([]);
    await s.close();
  });

  it('asks about "bee", records one mistake on "yes", then records "A" right', { meta: { guards: ['R271.8'] } }, async () => {
    const s = await talk(await start('It is a c _ t.', 'a', 'cat'));
    expect(await s.turn('bee')).toBe('The blank is the letter "B". Right?');
    expect(s.attempts()).toEqual([]);
    expect(await s.turn('yes')).toMatch(/not quite/i);
    expect(s.attempts()).toEqual([{ student: 'b', is_right: 0 }]);
    expect(await s.turn('A')).toMatch(/right/i);
    // reading-decision.ts never replaces a nonempty first answer.
    expect(s.attempts()).toEqual([{ student: 'b', is_right: 0 }]);
    await s.close();
  });

  it('records nothing on "bee" followed by "um, yes"', { meta: { guards: ['R271.9'] } }, async () => {
    const s = await talk(await start('It is a c _ t.', 'a', 'cat'));
    expect(await s.turn('bee')).toBe('The blank is the letter "B". Right?');
    expect(await s.turn('um, yes')).toBe('The blank is the letter "B". Right?');
    expect(s.attempts()).toEqual([]);
    await s.close();
  });

  it('re-asks instead of saving when the model says something else after check_answer', async () => {
    const started = await start('It is a c _ t.', 'a', 'cat');
    const spoken: string[] = [];
    const socket = await openVoice(started, spoken);
    started.voice.emit().toolCalls?.([{ callId: 't1', name: 'check_answer', args: { n: 1, answer: 'bee' } }]);
    await expect.poll(() => started.voice.raw.some((m) => JSON.stringify(m).includes('t1'))).toBe(true);
    started.voice.emit().botText?.('Shall we do the next one?', true);
    const before = spoken.length;
    started.voice.emit().userText?.('yes', true);
    await expect.poll(() => spoken.length).toBeGreaterThan(before);
    expect(spoken.at(-1)).toBe('The blank is the letter "B". Right?');
    expect(started.db.prepare('SELECT student, is_right FROM attempts').all()).toEqual([]);
    socket.terminate();
    await started.app.close();
    started.db.close();
  });

  it('re-asks when the model mentions the letter in another question after check_answer', async () => {
    const started = await start('It is a c _ t.', 'a', 'cat');
    const spoken: string[] = [];
    const socket = await openVoice(started, spoken);
    started.voice.emit().toolCalls?.([{ callId: 't2', name: 'check_answer', args: { n: 1, answer: 'bee' } }]);
    await expect.poll(() => started.voice.raw.some((m) => JSON.stringify(m).includes('t2'))).toBe(true);
    started.voice.emit().botText?.('You said "B". Do you need help?', true);
    const before = spoken.length;
    started.voice.emit().userText?.('yes', true);
    await expect.poll(() => spoken.length).toBeGreaterThan(before);
    expect(spoken.at(-1)).toBe('The blank is the letter "B". Right?');
    expect(started.db.prepare('SELECT student, is_right FROM attempts').all()).toEqual([]);
    socket.terminate();
    await started.app.close();
    started.db.close();
  });

  it('re-asks when an exact question is followed by a partial interrupted line', async () => {
    const started = await start('It is a c _ t.', 'a', 'cat');
    const spoken: string[] = [];
    const socket = await openVoice(started, spoken);
    started.voice.emit().toolCalls?.([{ callId: 't3', name: 'check_answer', args: { n: 1, answer: 'bee' } }]);
    await expect.poll(() => started.voice.raw.some((m) => JSON.stringify(m).includes('t3'))).toBe(true);
    started.voice.emit().botText?.('The blank is the letter "B". Right?', true);
    started.voice.emit().botText?.('Wait, let me', false);
    socket.send(JSON.stringify({ type: 'interrupt' }));
    const before = spoken.length;
    started.voice.emit().userText?.('yes', true);
    await expect.poll(() => spoken.length).toBeGreaterThan(before);
    expect(spoken.at(-1)).toBe('The blank is the letter "B". Right?');
    expect(started.db.prepare('SELECT student, is_right FROM attempts').all()).toEqual([]);
    socket.terminate();
    await started.app.close();
    started.db.close();
  });

  it('re-asks when Chinese follows the exact question after check_answer', async () => {
    const started = await start('It is a c _ t.', 'a', 'cat');
    const spoken: string[] = [];
    const socket = await openVoice(started, spoken);
    started.voice.emit().toolCalls?.([{ callId: 't4', name: 'check_answer', args: { n: 1, answer: 'bee' } }]);
    await expect.poll(() => started.voice.raw.some((m) => JSON.stringify(m).includes('t4'))).toBe(true);
    started.voice.emit().botText?.('The blank is the letter "B". Right? 你要跳过吗？', true);
    const before = spoken.length;
    started.voice.emit().userText?.('yes', true);
    await expect.poll(() => spoken.length).toBeGreaterThan(before);
    expect(spoken.at(-1)).toBe('The blank is the letter "B". Right?');
    expect(started.db.prepare('SELECT student, is_right FROM attempts').all()).toEqual([]);
    socket.terminate();
    await started.app.close();
    started.db.close();
  });

  it('asks about "dog" on "嗯, dog" for `It\'s a ____.` (key cat), saves on yes, saves nothing on no', { meta: { guards: ['R272.2'] } }, async () => {
    const yesRun = await talk(await start("It's a ____.", 'cat'));
    expect(await yesRun.turn('嗯, dog')).toBe('Did you say "dog"? Please tell me your answer clearly.');
    expect(yesRun.attempts()).toEqual([]);
    expect(await yesRun.turn('yes')).toMatch(/not quite/i);
    expect(yesRun.attempts()).toEqual([{ student: 'dog', is_right: 0 }]);
    await yesRun.close();
    const noRun = await talk(await start("It's a ____.", 'cat'));
    expect(await noRun.turn('嗯, dog')).toBe('Did you say "dog"? Please tell me your answer clearly.');
    expect(noRun.attempts()).toEqual([]);
    expect(await noRun.turn('no')).toBe('Okay, what is your answer?');
    expect(noRun.attempts()).toEqual([]);
    await noRun.close();
  });

  it('re-asks when the exact question appears mid-sentence after check_answer', { meta: { guards: ['R272.4'] } }, async () => {
    const started = await start('It is a c _ t.', 'a', 'cat');
    const spoken: string[] = [];
    const socket = await openVoice(started, spoken);
    started.voice.emit().toolCalls?.([{ callId: 't5', name: 'check_answer', args: { n: 1, answer: 'bee' } }]);
    await expect.poll(() => started.voice.raw.some((m) => JSON.stringify(m).includes('t5'))).toBe(true);
    started.voice.emit().botText?.('I don’t think the blank is the letter "B". Right?', true);
    const before = spoken.length;
    started.voice.emit().userText?.('yes', true);
    await expect.poll(() => spoken.length).toBeGreaterThan(before);
    expect(spoken.at(-1)).toBe('The blank is the letter "B". Right?');
    expect(started.db.prepare('SELECT student, is_right FROM attempts').all()).toEqual([]);
    socket.terminate();
    await started.app.close();
    started.db.close();
  });
});
