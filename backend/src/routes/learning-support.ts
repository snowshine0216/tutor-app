// Shared setup for the reading and voice route tests (learning.test.ts).
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { fakeVoice } from '../voice/fake-provider';
import { fakeProvider } from '../brain/fake';

export const setup = async (replies: string[], env: Record<string, string> = {}) => {
  const db = openDb(':memory:');
  const provider = fakeProvider(replies);
  const voice = fakeVoice();
  const app = await buildServer({ db, voice: () => voice.provider, config: testConfig(env), pickBrain: () => ({ missing: 'X' }),
    brainFor: () => ({ provider, effort: 'off' }) });
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
  return { db, provider, app, post, voice };
};

export const entry = { subject: 'math', topic: '凑十法', state: 'learned', note: '先摆十格框' };

export const lesson = {
  subject: 'english', sentence: 'Match the word.', keywords: [{ word: 'Match', meaning: '配对' }],
  meaning: '把单词和意思连起来。', prompt: '你想先看哪个词？', options: ['h. toys you can build with', 'c. not kind'],
};

type App = Awaited<ReturnType<typeof setup>>['app'];

// Open /ws/voice for a reading and collect every JSON message the page would receive.
export const listen = async (app: App, url: string) => {
  const socket = await app.injectWS(url, { headers: { host: 'localhost' } });
  const received: Record<string, unknown>[] = [];
  socket.on('message', (buf) => { try { received.push(JSON.parse(buf.toString())); } catch { /* audio */ } });
  return { socket, received };
};

export const done = async (app: App, db: { close(): unknown }) => {
  await app.close();
  db.close();
};
