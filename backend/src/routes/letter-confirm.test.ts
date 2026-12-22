import { expect, it } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { fakeVoice } from '../voice/fake-provider';
import { fakeProvider } from '../brain/fake';

const sheet = { subject: 'english', questions: [
  { kind: 'fill', sentence: 'Write the missing letter. s o _ p', answer: 'u', options: [], meaning: '补全单词 soup', prompt: '缺哪个字母？' },
] };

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

const setup = async () => {
  const db = openDb(':memory:');
  const voice = fakeVoice();
  const app = await buildServer({ db, config: testConfig({}), pickBrain: () => ({ missing: 'X' }),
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

it('F03 route: "you" then "yes" on s o _ p saves no mistake and speaks praise', async () => {
  const s = await setup();
  try {
    expect(await s.say('you')).toBe('Do you mean the letter "U"?');
    expect(s.db.prepare('SELECT * FROM attempts').all()).toEqual([]);
    expect(await s.say('yes')).toContain('Great job, "u" is right!');
    expect(s.count('attempts')).toEqual({ n: 0 });
  } finally { await s.close(); }
});
