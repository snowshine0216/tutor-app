import { describe, expect, it } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { fakeVoice } from '../voice/fake-provider';

const sheet = {
  subject: 'english',
  questions: [
    { kind: 'fill', sentence: "It's a ____.", answer: 'cat', options: [], meaning: '填词', prompt: '填什么？' },
    { kind: 'fill', sentence: 'z _ o', answer: 'o', options: [], meaning: '补全单词', prompt: '缺哪个字母？' },
  ],
};

const buildApp = async () => {
  const db = openDb(':memory:');
  const voice = fakeVoice();
  const app = await buildServer({
    db,
    config: testConfig({ TUTOR_FOLLOWUP_ENABLED: '1' }),
    pickBrain: () => ({ missing: 'X' }),
    brainFor: () => ({ provider: fakeProvider([JSON.stringify(sheet)]), effort: 'off' }),
    voice: () => voice.provider,
  });
  const { id } = (await app.inject({ method: 'POST', url: '/api/read', payload: { image: 'synthetic' } })).json();
  return { app, db, voice, id };
};

const waitForReply = async (spoken: string[], before: number) => {
  await expect.poll(() => spoken.length).toBeGreaterThan(before);
  return spoken.at(-1);
};

const openSession = async () => {
  const { app, db, voice, id } = await buildApp();
  const spoken: string[] = [];
  const socket = await app.injectWS(`/ws/voice?reading=${id}&q=1&auto=1`, { headers: { host: 'localhost' } }, {
    onInit: (ws) => ws.on('message', (data, binary) => {
      const frame = binary ? undefined : JSON.parse(data.toString());
      if (frame?.type === 'botText') spoken.push(frame.text);
    }),
  });
  const turn = async (text: string) => { const n = spoken.length; voice.emit().userText?.(text, true); return waitForReply(spoken, n); };
  const emitUser = async (text: string) => { voice.emit().userText?.(text, true); await new Promise((r) => setTimeout(r, 20)); };
  const emitBot = async (text: string) => { const n = spoken.length; voice.emit().botText?.(text, true); return waitForReply(spoken, n); };
  const attempts = () => db.prepare('SELECT student, is_right FROM attempts').all();
  const close = async () => { socket.terminate(); await app.close(); db.close(); };
  return { turn, emitUser, emitBot, spokenCount: () => spoken.length, attempts, close };
};

describe('contraction confirm on /ws/voice', () => {
  it('moves to question 2 and saves no row when "next" follows "对, dog"', { meta: { guards: ['R273.3'] } }, async () => {
    const s = await openSession();
    const before = s.spokenCount();
    await s.emitUser('对, dog');
    expect(s.spokenCount()).toBe(before);
    expect(await s.emitBot('What do you think goes in the blank?')).toBe('What do you think goes in the blank?');
    expect(s.attempts()).toEqual([]);
    expect(await s.turn('next')).toContain('z _ o');
    expect(s.attempts()).toEqual([]);
    await s.close();
  });

  it('asks about "dog" on "嗯, dog", moves to question 2 on "next", and saves no row', { meta: { guards: ['R274.1'] } }, async () => {
    const s = await openSession();
    expect(await s.turn('嗯, dog')).toBe('Did you say "dog"? Please tell me your answer clearly.');
    expect(s.attempts()).toEqual([]);
    expect(await s.turn('next')).toContain('z _ o');
    expect(s.attempts()).toEqual([]);
    await s.close();
  });
});
