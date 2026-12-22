import { expect, it } from 'vitest';
import { assessReadingAnswer } from '@tutor/shared';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';

// F03 root cause: over one- and several-letter blanks, spoken and through check_answer, no mistake appears
// that she did not make. [pattern, key, word, the wrong letters]
const BLANKS = [['s o _ p', 'u', 'soup', 'a'], ['_ i g', 'p', 'pig', 'b'], ['_ e a', 't', 'tea', 'c'],
  ['a _ _ l e', 'pp', 'apple', 'bb'], ['b _ _ k', 'oo', 'book', 'ee'], ['bu__er', 'tt', 'butter', 'pp'], ['h _ _ s e', 'ou', 'house', 'ai']] as const;
const NAMES: Record<string, string> = { a: 'a', b: 'bee', c: 'sea', e: 'e', i: 'eye', o: 'oh', p: 'pea', t: 'tea', u: 'you' };
const PREFIXES = ['', 'it is ', 'um, ', 'I mean ', 'yes, ', 'no, ', 'No ', '不，', '不是，'];

const lesson: KeyedLesson = { id: 'invariants', ...parseLesson(JSON.stringify({ subject: 'english', questions: BLANKS.map(([mask, key, word]) =>
  ({ kind: 'fill', sentence: `Write the missing letters. ${mask}`, answer: key, accepted: [word], options: [], meaning: '补全单词', prompt: '缺哪个字母？' })) })) };

const forms = (letters: string) => [[...letters].join(' '), [...letters].map((l) => NAMES[l]).join(' '), NAMES[letters[0]!]!];

type Case = { n: number; opener: string; reply: string; said: string[]; refused?: string; tool: boolean };

const caseOf = (n: number, key: string, wrong: string, [opener, text, letters, prefix, tool]: readonly [string, string, string, string, boolean]): Case => {
  const before = opener === forms(key)[1] ? key : opener ? wrong : '';
  const refuses = /^(?:no|不)/i.test(prefix) && before.startsWith(letters);
  return { n, opener, reply: prefix + text, said: [before, letters], refused: refuses ? letters : undefined, tool };
};

const casesOf = ([, key, word, wrong]: (typeof BLANKS)[number], index: number): Case[] => {
  const openers = ['', forms(key)[1]!, forms(wrong)[1]!];
  const cores = [...[key, wrong].flatMap((letters) => forms(letters).map((text) => [text, letters] as const)), [word, word] as const];
  const said = openers.flatMap((opener) => cores.map(([text, letters]) => [opener, text, letters] as const));
  const replies = said.flatMap((row) => PREFIXES.map((prefix) => [...row, prefix] as const));
  return replies.flatMap((row) => [false, true].map((tool) => caseOf(index + 1, key, wrong, [...row, tool])));
};

const run = async ({ n, opener, reply, tool }: Case) => {
  const wrong: string[] = [];
  const kit = readingKit(lesson, { focus: () => n, onAnswer: (_q, answer, v) => { if (!v.right) wrong.push(answer); } });
  const say = (text: string) => { kit.resolveTurn(text, n); kit.noteAudioDone(); };
  if (opener) say(opener);
  const before = wrong.length; // an opener graded on its own is not the reply's doing
  if (tool) await kit.run([{ callId: reply, name: 'check_answer', args: { n, answer: reply } }]);
  else say(reply);
  say('yes');
  return { wrong, later: wrong.slice(before) };
};

// She said the letters when they are what she named, one of them repeated or not; a name that fits the
// printed pattern ("sea" for _ e a) is the word she said.
const saidThose = (answer: string, { n, opener, reply, said }: Case) => {
  const shape = new RegExp(`^${BLANKS[n - 1]![0].replace(/ /g, '').replace(/_+/g, '[a-z]+')}$`);
  return (answer.length > 1 && shape.test(answer) && `${opener} ${reply}`.includes(answer))
    || said.some((letters) => letters && (answer === letters || (new Set(letters).size === 1 && answer === letters[0])));
};

it('F03 invariants: no false mistake over one- and several-letter blanks', async () => {
  const results = await Promise.all(BLANKS.flatMap(casesOf).map(async (c) => ({ c, ...await run(c) })));
  const show = (rows: typeof results) => rows.map(({ c, wrong }) =>
    `${c.n}|${c.opener}|${c.reply}|${c.tool ? 'tool' : 'spoken'} -> ${wrong.join()}`).slice(0, 15);
  const accepted = (c: Case) => {
    const a = assessReadingAnswer(lesson.questions[c.n - 1]!, c.reply);
    return a.kind === 'verdict' && a.verdict.right;
  };
  expect(show(results.filter(({ c, later }) => later.length && accepted(c)))).toEqual([]);
  expect(show(results.filter(({ c, wrong }) => wrong.some((answer) => !saidThose(answer, c))))).toEqual([]);
  expect(show(results.filter(({ c, later }) => c.refused && later.includes(c.refused)))).toEqual([]);
});
