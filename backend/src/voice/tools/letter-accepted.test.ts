import { expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';

// F03 round 8: an accepted answer still wins behind hesitations, framing and tails. [mask, key, word, wrong]
const BLANKS = [['s o _ p', 'u', 'soup', 'a'], ['_ i g', 'p', 'pig', 'b'], ['_e', 'b', 'be', 'a'], ['a _ _ l e', 'pp', 'apple', 'bb'],
  ['b _ _ k', 'oo', 'book', 'ee'], ['h _ _ s e', 'ou', 'house', 'ai'],
  ['r _ _ _ t', 'igh', 'right', 'ee'], ['d _ g', 'o', 'dog', 'a'], ['c _ t', 'a', 'cat', 'o']] as const;
const NAMES: Record<string, string> = { a: 'a', b: 'bee', e: 'e', g: 'gee', h: 'aitch', i: 'eye', o: 'oh', p: 'pea', u: 'you', y: 'why' };
const BEFORE = ['', 'um, ', 'uh ', '嗯，', 'oh, ', 'um, oh, ', 'I think ', 'it is ', 'the ', 'um, the ', 'um, I think it is '];
const AFTER = ['', ' yes', ' yeah', ' please', ' 吧', '呀', ' 对', ' yes please'];

const lesson: KeyedLesson = { id: 'accepted', ...parseLesson(JSON.stringify({ subject: 'english', questions: BLANKS.map(([mask, key, word]) =>
  ({ kind: 'fill', sentence: `Write the missing letters. ${mask}`, answer: key, accepted: [word], options: [], meaning: '补全单词', prompt: '缺哪个字母？' })) })) };

const spelled = (letters: string) => [...letters].join(' ');
const named = (letters: string) => [...letters].map((l) => NAMES[l]).join(' ');

const session = (n: number, opener: string) => {
  const saved: Array<[string, boolean]> = [];
  const kit = readingKit(lesson, { judgeAnswers: true, focus: () => n, onAnswer: (_q, answer, v) => saved.push([answer, v.right]) });
  const say = (text: string) => {
    const turn = kit.resolveTurn(text, n);
    kit.noteAudioDone();
    return turn.kind === 'reply' ? turn.speak : turn.kind;
  };
  const check = (answer: string) => kit.run([{ callId: answer, name: 'check_answer', args: { n, answer } }]);
  if (opener) say(opener);
  return { say, check, saved };
};

type Case = { n: number; opener: string; reply: string; tool: boolean };

const casesOf = ([, key, word, wrong]: (typeof BLANKS)[number], i: number): Case[] => {
  const forms = [spelled(key), named(key), word, spelled(word)];
  const replies = BEFORE.flatMap((before) => AFTER.flatMap((after) => forms.map((form) => before + form + after)));
  return ['', named(wrong), named(key)].flatMap((opener) =>
    [false, true].flatMap((tool) => replies.map((reply) => ({ n: i + 1, opener, reply, tool }))));
};

const run = async ({ n, opener, reply, tool }: Case) => {
  const s = session(n, opener);
  const before = s.saved.length;
  if (tool) await s.check(reply);
  else s.say(reply);
  s.say('yes');
  return s.saved.slice(before).filter(([, right]) => !right).map(([answer]) => answer);
};

it('F03 accepted: hesitations, framing and tails around any accepted form never save a mistake', { meta: { guards: ['R233.81'] }, timeout: 30_000 }, async () => {
  const bad = await Promise.all(BLANKS.flatMap(casesOf).map(async (c) => ({ c, wrong: await run(c) })));
  expect(bad.filter(({ wrong }) => wrong.length).map(({ c, wrong }) =>
    `${c.n}|${c.opener}|${c.reply}|${c.tool ? 'tool' : 'spoken'} -> ${wrong.join()}`).slice(0, 20)).toEqual([]);
}); // seconds of work; it passed 5s under a loaded suite

it.each([[1, 'um, u'], [4, 'um, a p p l e'], [4, 'a p p l e yes'], [4, 'um, the a p p l e'], [4, 'oh, a p p l e'], [1, 'um, soup'], [5, 'book yes'],
  [7, 'the right'], [7, 'the right 对'], [7, 'um, the right please']] as const)(
  'F03 accepted: question %i, %s is right at once', { meta: { guards: ['R233.82'], cases: [
    'F03 accepted: question 1, um, u is right at once', 'F03 accepted: question 4, um, a p p l e is right at once',
    'F03 accepted: question 4, a p p l e yes is right at once',
    'F03 accepted: question 4, um, the a p p l e is right at once',
    'F03 accepted: question 4, oh, a p p l e is right at once', 'F03 accepted: question 1, um, soup is right at once',
    'F03 accepted: question 5, book yes is right at once', 'F03 accepted: question 7, the right is right at once',
    'F03 accepted: question 7, the right 对 is right at once',
    'F03 accepted: question 7, um, the right please is right at once',
  ] } }, (n, reply) => {
    for (const s of [session(n, ''), session(n, 'bee')]) {
      s.say(reply);
      expect(s.saved.map((row) => row[1])).toEqual([true]);
    }
  });

it.each(['p p l e s x', 'b c d e f g', 'um, bee bee pea pea tea tea'])(
  'F03 accepted: %s is more letters than the blank has in any form, so it asks which letters', { meta: { guards: ['R233.83'], cases: [
    'F03 accepted: p p l e s x is more letters than the blank has in any form, so it asks which letters',
    'F03 accepted: b c d e f g is more letters than the blank has in any form, so it asks which letters',
    'F03 accepted: um, bee bee pea pea tea tea is more letters than the blank has in any form, so it asks which letters',
  ] } }, (reply) => {
    const s = session(4, '');
    expect(s.say(reply)).toBe('Tell me like this: the first blank is Z. What is the first missing letter?');
    s.say('yes');
    expect(s.saved).toEqual([]);
  });

it('F03 accepted: repeated right forms in p p l e p p are marked right at once', { meta: { guards: ['R233.84'] } }, () => {
  const s = session(4, 'bee bee');
  expect(s.say('p p l e p p')).toMatch(/great job/i);
  expect(s.saved).toEqual([['pple', true]]);
});
