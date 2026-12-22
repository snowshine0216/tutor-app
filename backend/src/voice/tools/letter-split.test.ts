import { judgeReading, readAsMain } from '@tutor/shared';
import { describe, expect, it } from 'vitest';
import { parseLesson, type KeyedLesson, type KeyedQuestion } from '../../brain/reading';
import { readingKit } from './reading';

// F03 independent grade: speech recognition may write a right answer in two pieces ("ice cream", "cat S"). Whatever
// main's checker accepts, at once or after asking back, is recorded as right and never as a mistake.
const BLANKS = [['s o _ p', 'u', 'soup'], ['_ i g', 'p', 'pig'], ['c _ t', 'a', 'cat'], ['i c e c r _ a m', 'e', 'icecream'],
  ['g o o d b _ e', 'y', 'goodbye'], ['r a i n b _ w', 'o', 'rainbow'], ['b e d r _ o m', 'o', 'bedroom'],
  ['a _ _ l e', 'pp', 'apple'], ['b _ _ k', 'oo', 'book'], ['f o o t b _ l l', 'a', 'football'],
  ['I have two cat_.', 's', 'cats'], ['I see two dog_.', 's', 'dogs'], ['She like_ milk.', 's', 'likes']] as const;
const NAMES: Record<string, string> = { a: 'ay', e: 'ee', o: 'oh', p: 'pea', s: 'ess', u: 'you', y: 'why' };

const lesson: KeyedLesson = { id: 'split', ...parseLesson(JSON.stringify({ subject: 'english', questions: BLANKS.map(([sentence, answer, word]) =>
  ({ kind: 'fill', sentence, answer, accepted: [word], options: [], meaning: '补全单词', prompt: '缺哪个字母？' })) })) };

// Every place the completed word can break, and the word followed by the letter or its name.
const pieces = (word: string, key: string) => [
  ...Array.from({ length: word.length - 1 }, (_, i) => `${word.slice(0, i + 1)} ${word.slice(i + 1)}`),
  `${word} ${key.toUpperCase()}`, `${word.slice(0, -1)} ${word.slice(-1).toUpperCase()}`, `${word} ${NAMES[key[0]!]}`,
];

// Right by main's checker: graded right, asked back and then right, or judged right as said ("a pple").
const acceptedByMain = (q: KeyedQuestion, said: string) => {
  if (judgeReading(q, said)?.right) return true;
  const a = readAsMain(q, said);
  if (a.kind === 'verdict') return a.verdict.right;
  return a.kind === 'confirm' && a.reason !== 'ambiguous' && Boolean(judgeReading(q, a.candidate)?.right);
};

const run = async (n: number, reply: string, opener: string, tool: boolean) => {
  const saved: boolean[] = [];
  const kit = readingKit(lesson, { focus: () => n, onAnswer: (_q, _a, v) => saved.push(v.right) });
  const say = (text: string) => { kit.resolveTurn(text, n); kit.noteAudioDone(); };
  if (opener) say(opener);
  if (tool) await kit.run([{ callId: reply, name: 'check_answer', args: { n, answer: reply } }]);
  else say(reply);
  say('yes');
  return saved;
};

// Each reply on the first turn and with a wrong letter open, spoken and through check_answer.
const ways = (n: number, reply: string, size: number) => ['', Array(size).fill('jay').join(' ')]
  .flatMap((opener) => [false, true].map((tool) => [n, reply, opener, tool] as const));

const casesOf = ([, key, word]: (typeof BLANKS)[number], i: number) => pieces(word, key)
  .filter((reply) => acceptedByMain(lesson.questions[i]!, reply))
  .flatMap((reply) => ways(i + 1, reply, key.length));

const CASES = BLANKS.flatMap(casesOf);

describe('F03 a right answer in two pieces', () => {
  it('is something main accepts for every blank here', () => {
    expect(new Set(CASES.map(([n]) => n)).size).toBe(BLANKS.length);
  });

  it('is recorded as right and never as a mistake, first turn and with a letter open', async () => {
    const results = await Promise.all(CASES.map(async (c) => ({ c, saved: await run(...c) })));
    expect(results.filter(({ saved }) => !saved.includes(true) || saved.includes(false))
      .map(({ c: [n, reply, opener, tool], saved }) => `${n}|${opener}|${reply}|${tool ? 'tool' : 'spoken'} -> ${saved.join() || '-'}`)).toEqual([]);
  });

  it.each([[4, 'ice cream', 'ice cream'], [5, 'good bye', 'good bye'], [11, 'cat S', 'cat S'], [6, 'um, rain bow', 'rain bow']])(
    'question %i, "%s" is asked back as main does, also with a letter open', (n, reply, heard) => {
      for (const opener of ['', 'jay']) {
        const kit = readingKit(lesson, { focus: () => n });
        if (opener) { kit.resolveTurn(opener, n); kit.noteAudioDone(); }
        expect(kit.resolveTurn(reply, n)).toMatchObject({ speak: `Did you say "${heard}"? Please tell me your answer clearly.` });
      }
    });

  // Spoken, main asks back the words before "next"; through check_answer it does not, so neither do we.
  it.each([[1, 'so up next'], [4, 'ice cream，下一题'], [8, 'ap ple 跳过']])('question %i, "%s" with a letter open is recorded as right', async (n, reply) => {
    expect(await run(n, reply, Array(n === 8 ? 2 : 1).fill('jay').join(' '), false)).toEqual([true]);
  });

  it.each([[4, 'ice crime'], [6, 'rain bough'], [11, 'cat F']])('question %i, the wrong "%s" still asks which letter', (n, reply) => {
    const kit = readingKit(lesson, { focus: () => n });
    expect(kit.resolveTurn(reply, n)).toMatchObject({ speak: 'Which letter is missing? Just tell me the letter.' });
  });
});
