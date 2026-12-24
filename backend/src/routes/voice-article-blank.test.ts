import { describe, expect, it } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { fakeVoice } from '../voice/fake-provider';

const sheet = (sentence: string, answer: string, evidence?: string) => ({
  subject: 'english',
  questions: [[sentence, answer], ['z _ o', 'o']].map(([s, a]) => ({ kind: 'fill', sentence: s, answer: a, ...(s === sentence && evidence ? { evidence } : {}), options: [], meaning: '补全单词', prompt: '缺哪个字母？' })),
});

// The server on an in-memory database, holding this one read sheet.
const start = async (sentence: string, key: string, evidence?: string) => {
  const db = openDb(':memory:');
  const voice = fakeVoice();
  const app = await buildServer({
    db, config: testConfig({}), pickBrain: () => ({ missing: 'X' }),
    brainFor: () => ({ provider: fakeProvider([JSON.stringify(sheet(sentence, key, evidence))]), effort: 'off' }),
    voice: () => voice.provider,
  });
  const { id } = (await app.inject({ method: 'POST', url: '/api/read', payload: { image: 'synthetic' } })).json();
  return { app, db, voice, id };
};

type Started = Awaited<ReturnType<typeof start>>;

// Her side of the real /ws/voice route: each turn waits for what the page says next.
const talk = async ({ app, voice, id }: Started) => {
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
  return { socket, turn };
};

// Her reply and, where given, her answer to the question it brings.
const say = async (sentence: string, key: string, heard: string, evidence?: string, then?: string) => {
  const started = await start(sentence, key, evidence);
  const { socket, turn } = await talk(started);
  const asked = await turn(heard);
  const reply = then ? await turn(then) : asked;
  const attempts = started.db.prepare('SELECT student, is_right FROM attempts').all();
  socket.terminate();
  await started.app.close();
  started.db.close();
  return { asked, reply, attempts };
};

describe('T113: a spaced word after the article on the voice route', () => {
  it.each([
    ['It is a c _ t.', 'a', 'cat'],
    ['This is a d _ g.', 'o', 'dog'],
    ['I see a b _ r d.', 'i', 'bird'],
    ['I see a n _ s.', 't', 'ants'],
    ["It's a c _ t.", 'a', 'cat'],
    ['It is a c _ t.', 'a', 'It is a c a t.'],
    ['Am I a g _ r l?', 'i', 'girl'],
  ])('saves no mistake on %s keyed %s for the reply %s', async (sentence, key, word) => {
    const turn = await say(sentence, key, word);
    expect(turn.attempts).toEqual([]);
    expect(turn.reply).toContain(`"${key}" is right`);
  });

  it.each([["It's a b _ r _.", 'bird', 'a b i r d'], ["It's a h _ u s e.", 'house', "It's a h o u s e."]])(
    'saves no mistake on %s keyed with the word %s for the letters read aloud', async (sentence, key, heard) => {
      const turn = await say(sentence, key, heard);
      expect(turn.attempts).toEqual([]);
      expect(turn.reply).toContain('is right');
    });

  it('saves no mistake when the key is the word with its article after I', async () => {
    const turn = await say('Am I a g _ r l?', 'a girl', 'girl');
    expect(turn.attempts).toEqual([]);
    expect(turn.reply).toContain('is right');
  });

  it.each([['I a _ a girl.', 'm', 'am', 'em', 'M'], ["It's i _ the box.", 'n', 'in', 'en', 'N'], ["I'm a _ school.", 't', 'at', 'T T', 'T'],
    ['We a _ l go home.', 'l', undefined, 'ell', 'L'], ['a _ e', 'p', undefined, 'pee', 'P']])(
    'asks about the letter and saves no mistake on %s keyed %s with the evidence %s for the reply %s', async (sentence, key, evidence, heard, letter) => {
      const turn = await say(sentence, key, heard, evidence);
      expect(turn.attempts).toEqual([]);
      expect(turn.reply).toContain(`Do you mean the letter "${letter}"?`);
    });

  it.each([['I _ m a girl.', 'am', 'a em', 'A, M'], ['Look _ t a cat.', 'at', 'a tea', 'A, T'], ['The cat is _ n a box.', 'on', 'oh en', 'O, N']])(
    'asks about every letter on %s keyed %s for the reply %s, and a yes saves no mistake', async (sentence, key, heard, letters) => {
      const turn = await say(sentence, key, heard, undefined, 'yes');
      expect(turn.asked).toContain(letters);
      expect(turn.attempts).toEqual([]);
      expect(turn.reply).toContain('is right');
    });

  it('never names the joined letters as the answer', async () => {
    const turns = await Promise.all(['It is a c a t.', 'dog'].map((said) => say('It is a c _ t.', 'a', said)));
    expect(turns.map((turn) => turn.reply?.includes('acat'))).toEqual([false, false]);
  });
});
