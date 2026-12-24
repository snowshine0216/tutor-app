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
    config: testConfig({}),
    pickBrain: () => ({ missing: 'X' }),
    brainFor: () => ({ provider: fakeProvider([JSON.stringify(sheet)]), effort: 'off' }),
    voice: () => voice.provider,
  });
  const { id } = (await app.inject({ method: 'POST', url: '/api/read', payload: { image: 'synthetic' } })).json();
  return { app, db, voice, id };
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
  const turn = async (text: string) => {
    const before = spoken.length;
    voice.emit().userText?.(text, true);
    await expect.poll(() => spoken.length).toBeGreaterThan(before);
    return spoken.at(-1);
  };
  const attempts = () => db.prepare('SELECT student, is_right FROM attempts').all();
  const close = async () => { socket.terminate(); await app.close(); db.close(); };
  return { turn, attempts, close };
};

describe('contraction confirm on /ws/voice', () => {
  it('moves to question 2 and saves no row when "next" follows "对, dog"', { meta: { guards: ['R273.3'] } }, async () => {
    const s = await openSession();
    expect(await s.turn('对, dog')).toBe('Did you say "dog"? Please tell me your answer clearly.');
    expect(s.attempts()).toEqual([]);
    expect(await s.turn('next')).toContain('z _ o');
    expect(s.attempts()).toEqual([]);
    await s.close();
  });
});
