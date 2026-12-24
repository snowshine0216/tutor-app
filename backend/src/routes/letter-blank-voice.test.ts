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
    config: testConfig({}),
    pickBrain: () => ({ missing: 'X' }),
    brainFor: () => ({ provider: fakeProvider([JSON.stringify(sheet(sentence, key, evidence))]), effort: 'off' }),
    voice: () => voice.provider,
  });
  const { id } = (await app.inject({ method: 'POST', url: '/api/read', payload: { image: 'synthetic' } })).json();
  return { app, db, voice, id };
};

const talk = async (started: Awaited<ReturnType<typeof start>>) => {
  const spoken: string[] = [];
  const socket = await started.app.injectWS(`/ws/voice?reading=${started.id}&q=1&auto=1`, { headers: { host: 'localhost' } }, {
    onInit: (ws) => ws.on('message', (data, binary) => {
      const frame = binary ? undefined : JSON.parse(data.toString());
      if (frame?.type === 'botText') spoken.push(frame.text);
    }),
  });
  const turn = async (text: string) => {
    const before = spoken.length;
    started.voice.emit().userText?.(text, true);
    await expect.poll(() => spoken.length).toBeGreaterThan(before);
    return spoken.at(-1);
  };
  const attempts = () => started.db.prepare('SELECT student, is_right FROM attempts').all();
  const close = async () => {
    socket.terminate();
    await started.app.close();
    started.db.close();
  };
  return { turn, attempts, close };
};

describe('T112: letter blank confirmation on the real /ws/voice route', () => {
  it('records "cat" on `It is a c _ t.` right at once', async () => {
    const s = await talk(await start('It is a c _ t.', 'a', 'cat'));
    const reply = await s.turn('cat');
    expect(reply).toMatch(/right/i);
    expect(s.attempts()).toEqual([]);
    await s.close();
  });

  it('asks about "bee", records one mistake on "yes", then records "A" right', async () => {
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

  it('records nothing on "bee" followed by "um, yes"', async () => {
    const s = await talk(await start('It is a c _ t.', 'a', 'cat'));
    expect(await s.turn('bee')).toBe('The blank is the letter "B". Right?');
    expect(await s.turn('um, yes')).toBe('The blank is the letter "B". Right?');
    expect(s.attempts()).toEqual([]);
    await s.close();
  });
});
