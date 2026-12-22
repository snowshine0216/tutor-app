import { expect, it } from 'vitest';
import { assessReadingAnswer } from '@tutor/shared';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';

// F03 root cause: over one- and several-letter blanks, spoken and through check_answer, no mistake appears
// that she did not make. [pattern, key, word, the wrong letters]
const BLANKS = [['s o _ p', 'u', 'soup', 'a'], ['_ i g', 'p', 'pig', 'b'], ['_ e a', 't', 'tea', 'c'],
  ['_e', 'b', 'be', 'a'], ['a _ _ l e', 'pp', 'apple', 'bb'], ['b _ _ k', 'oo', 'book', 'ee'], ['bu__er', 'tt', 'butter', 'pp'], ['h _ _ s e', 'ou', 'house', 'ai'],
  ['d _ g', 'o', 'dog', 'a'], ['c _ t', 'a', 'cat', 'o']] as const;
const NAMES: Record<string, string> = { a: 'a', b: 'bee', c: 'sea', e: 'e', i: 'eye', o: 'oh', p: 'pea', t: 'tea', u: 'you' };
const PREFIXES = ['', 'it is ', 'um, ', 'I mean ', 'yes, ', 'no, ', 'No ', '不，', '不是，'];

const lesson: KeyedLesson = { id: 'invariants', ...parseLesson(JSON.stringify({ subject: 'english', questions: BLANKS.map(([mask, key, word]) =>
  ({ kind: 'fill', sentence: `Write the missing letters. ${mask}`, answer: key, accepted: [word], options: [], meaning: '补全单词', prompt: '缺哪个字母？' })) })) };

const forms = (letters: string) => [[...letters].join(' '), [...letters].map((l) => NAMES[l]).join(' '), NAMES[letters[0]!]!];

type Case = { n: number; opener: string; reply: string; said: readonly string[]; refused?: string; tool: boolean };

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
  const atOnce = wrong.slice(before);
  say('yes');
  return { wrong, atOnce, later: wrong.slice(before) };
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

// A mixed Chinese/English reply: the Chinese is never part of her answer. [English part, the letters it names]
const CORES = [['you', 'u'], ["it's you", 'u'], ['the letter you', 'u'], ['a U', 'u'], ["it's O U", 'ou'], ['O U', 'ou'], ['a', 'a'], ['u', 'u'],
  ['bee', 'b'], ['P P', 'pp'], ['the P P', 'pp'], ['pea pea', 'pp'], ['it is a a', 'aa'], ['it\'s oh', 'o'], ['oh you', 'ou'], ['oh a', 'oa'], ['good', ''], ['it is good', ''], ['soup', ''], ['apple', '']] as const;
const ZH_BEFORE = ['好的，', '我说 ', '没错，', '妈妈说 ', '老师，', '我们老师讲过是', '刚才那个', '哈哈 ', '这道题我会，', '应该填', '我觉得是', '答案是', '嗯，',
  '应该是 ', '老师 ', '那个 ', '我们老师说 ', '就是 ', '没错 ', '这个字母是 ', '对，'];
const ZH_AFTER = ['', '。', ' 吧', '呀', ' 对吧？', ' 就这个', ' 我写好了', ' 不对', ' 吗', ' 老师你看', ' 可以吗'];
type Mixed = { core: string; letters: string; reply: string };

const mixedReplies = (): Mixed[] => {
  const zh = [...ZH_BEFORE.map((before) => [before, ''] as const), ...ZH_AFTER.map((after) => ['', after] as const),
    ['我说 ', ' 呀'] as const, ['妈妈，', ' 对不对'] as const];
  const all = CORES.flatMap(([core, letters]) => zh.map(([before, after]) => ({ core, letters, reply: `${before}${core}${after}` })));
  return all.filter(({ reply }) => /\p{Script=Han}/u.test(reply));
};

const mixedCase = (i: number, opener: string, tool: boolean, row: Mixed) => {
  const [, key, , wrong] = BLANKS[i]!;
  // Where two letters are missing, the "a" of "a U" is one of them.
  const two = row.core === 'a U' && key.length > 1 ? 'au' : row.letters;
  // Where one letter is missing, the "oh" of "oh a" or "oh you" is a hesitation.
  const one = row.core === 'oh a' ? 'a' : 'u';
  const letters = /^oh (?:a|you)$/.test(row.core) && key.length === 1 ? one : two;
  return { ...row, n: i + 1, opener, said: [opener ? wrong : '', letters], tool };
};

const mixedCases = () => {
  const replies = mixedReplies();
  const asked = BLANKS.flatMap(([, , , wrong], i) => ['', forms(wrong)[1]!].map((opener) => [i, opener] as const));
  const channels = asked.flatMap(([i, opener]) => [false, true].map((tool) => [i, opener, tool] as const));
  return channels.flatMap(([i, opener, tool]) => replies.map((row) => mixedCase(i, opener, tool, row)));
};

it('F03 invariants: the Chinese in a mixed reply is never graded as her answer', async () => {
  const results = await Promise.all(mixedCases().map(async (c) => ({ c, ...await run(c) })));
  const show = (rows: typeof results) => rows.map(({ c, wrong }) =>
    `${c.n}|${c.opener}|${c.reply}|${c.tool ? 'tool' : 'spoken'} -> ${wrong.join()}`).slice(0, 15);
  expect(show(results.filter(({ c, wrong }) => wrong.some((answer) => !saidThose(answer.toLowerCase(), c))))).toEqual([]);
  // At once, only as many letters as the blank takes, and only letters she named.
  const stray = (c: Case, answer: string) => answer.length !== BLANKS[c.n - 1]![1].length || !saidThose(answer.toLowerCase(), c);
  expect(show(results.filter(({ c, atOnce }) => atOnce.some((answer) => stray(c, answer))))).toEqual([]);
  const accepted = (n: number, text: string) => {
    const a = assessReadingAnswer(lesson.questions[n - 1]!, text);
    return a.kind === 'verdict' && a.verdict.right;
  };
  expect(show(results.filter(({ c, later }) => later.length && accepted(c.n, c.core)))).toEqual([]);
});

// A reply that names exactly the right letters, refusing nothing, never lets the next yes save a wrong.
const REFUSING = /^(?:no|不)|不对|不是/i;

// A single letter name in a blank for several ("pea" for pp) does not name them all.
const oneNameOfSeveral = ({ said, reply }: Case) => said[1]!.length > 1 && reply.split(NAMES[said[1]![0]!]!).length === 2;

it('F03 invariants: after the right letters are named, the next yes saves no wrong', async () => {
  const named = [...BLANKS.flatMap(casesOf), ...mixedCases()].filter((c) => c.said[1] === BLANKS[c.n - 1]![1] && !REFUSING.test(c.reply) && !oneNameOfSeveral(c));
  const results = await Promise.all(named.map(async (c) => ({ c, ...await run(c) })));
  const byYes = results.filter(({ atOnce, later }) => later.length > atOnce.length);
  expect(byYes.map(({ c, later }) => `${c.n}|${c.opener}|${c.reply}|${c.tool ? 'tool' : 'spoken'} -> ${later.join()}`).slice(0, 15)).toEqual([]);
});
