import { expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';

// F03 round 3: while a letter question is open, asking again is the default. Only a yes, a clear letter or a right answer is graded.
const blank = (sentence: string, answer: string, accepted: string[] = []) =>
  ({ kind: 'fill', sentence, answer, accepted, options: [], meaning: '补全单词', prompt: '缺哪个字母？' });
const lesson: KeyedLesson = { id: 'open', ...parseLesson(JSON.stringify({ subject: 'english', questions: [
  blank('Write the missing letter. s o _ p', 'u', ['soup']),
  blank('Write the missing letter. _ i g', 'p'),
  blank('Write the missing letter. _ e a', 't', ['tea']),
  blank('Write the missing letters. b _ _ k', 'oo'),
] })) };

type Saved = ReadonlyArray<readonly [number, string, boolean]>;
const session = (start: number, heard?: string) => {
  let focus = start;
  const saved: Array<[number, string, boolean]> = [];
  const kit = readingKit(lesson, { focus: () => focus, onAnswer: (q, answer, v) => saved.push([q, answer, v.right]) });
  const say = (text: string) => {
    const turn = kit.resolveTurn(text, focus);
    if (turn.kind === 'advance') focus = turn.nextN;
    kit.noteAudioDone();
    return turn.kind === 'reply' ? turn.speak : turn.kind;
  };
  const check = async (answer: string) =>
    (await kit.run([{ callId: answer, name: 'check_answer', args: { n: focus, answer } }]))[0]!.output as Record<string, unknown>;
  if (heard) say(heard);
  return { say, check, saved };
};

const ask = (letter: string) => `Do you mean the letter "${letter}"?`;
const B: Saved = [[2, 'b', false]];

// Nothing but hesitation, framing or Chinese that names no letter keeps the open letter.
const UNLISTED = ['thank you', 'um', '没错', '下一题吧', '太难了', '这个好难', '我选好了', '老师', '等等我想想'];
// Naming another letter or word drops it, so a later "yes" has nothing to save.
const NAMING = ['go', 'you are right', 'you are', 'wrong', 'again', 'exactly', 'pass', 'help', 'good', 'banana',
  'I see a dog', 'a or u', 'good next', 'wrong, next', 'bee next', 'sit', 'the big one', 'oh no'];
const WHICH = 'Which letter is missing? Just tell me the letter.';

it('F03 open question: "oh, um" is the letter O, asked in place of the open one', () => {
  const s = session(2, 'bee');
  expect(s.say('oh, um')).toBe(ask('O'));
  expect(s.saved).toEqual([]);
});

it.each(UNLISTED)('F03 open question: %s saves nothing and asks the same letter again', (reply) => {
  const s = session(2, 'bee');
  expect(s.say(reply)).toBe(ask('B'));
  expect(s.saved).toEqual([]);
  s.say('yes');
  expect(s.saved).toEqual(B);
});

it.each(UNLISTED)('F03 check_answer(%s) during the open question saves nothing', async (answer) => {
  const s = session(2, 'bee');
  expect(await s.check(answer)).toMatchObject({ checked: false, confirm: true });
  expect(s.saved).toEqual([]);
  s.say('yes');
  expect(s.saved).toEqual(B);
});

it.each(NAMING)('F03 open question: %s drops the letter and asks which one', (reply) => {
  const s = session(2, 'bee');
  expect(s.say(reply)).toBe(WHICH);
  s.say('yes');
  expect(s.saved).toEqual([]);
});

it.each(NAMING)('F03 check_answer(%s) drops the open letter and saves nothing', async (answer) => {
  const s = session(2, 'bee');
  expect(await s.check(answer)).toMatchObject({ checked: false, next: WHICH });
  s.say('yes');
  expect(s.saved).toEqual([]);
});

it('F03 open question: 错了 takes the letter back', () => {
  const s = session(2, 'bee');
  expect(s.say('错了')).toBe('Okay, what is your answer?');
  s.say('yes');
  expect(s.saved).toEqual([]);
});

const WORDS = ['good', 'wrong', 'again', 'dog', 'blue', 'go', 'done', 'right', 'really', 'nothing', 'letter', 'finish', 'ready',
  'apple', 'mom', 'sorry', 'cat', 'hello', 'bye', 'twelve', '不会吧', '好难啊', '然后呢', '我要喝水', '对不起', '小猫'];
const SHAPES = [(w: string) => w, (w: string) => `${w}.`, (w: string) => `${w} ${w}`, (w: string) => `um, ${w}`,
  (w: string) => `oh ${w}`, (w: string) => `it is ${w}`, (w: string) => `yes ${w}`, (w: string) => `no ${w}`,
  (w: string) => `${w}, please`, (w: string) => `I ${w} it`, (w: string) => `${w} next`, (w: string) => `老师 ${w}`];

it('F03 property: no generated non-letter reply writes an attempt, spoken or through check_answer', async () => {
  // "yes right" and "oh right" are a yes to the open letter, so they are graded on purpose.
  const replies = WORDS.flatMap((word) => SHAPES.map((shape) => shape(word)))
    .filter((reply) => !['yes right', 'yes letter', 'oh right'].includes(reply));
  const spoken = replies.filter((reply) => { const s = session(2, 'bee'); s.say(reply); return s.saved.length > 0; });
  expect(spoken).toEqual([]);
  const tooled = await Promise.all(replies.map(async (reply) => {
    const s = session(2, 'bee');
    await s.check(reply);
    return s.saved.length ? reply : '';
  }));
  expect(tooled.filter(Boolean)).toEqual([]);
});

it.each(['soup', 's o u p', 'it is soup', 'soup next'])('F03 open question: the right answer %s is graded as right', (reply) => {
  const s = session(1, 'bee');
  s.say(reply);
  expect(s.saved.map((row) => row[2])).toEqual([true]);
});

it('F03 open question: a right word that is also a letter name stays the word', () => {
  const s = session(3, 'bee');
  s.say('tea');
  expect(s.saved.map((row) => row[2])).toEqual([true]);
});

it('F03 check_answer(soup next) during the open question never stores the phrase', async () => {
  const s = session(2, 'bee');
  await s.check('pig next');
  s.say('yes');
  expect(s.saved).toEqual([[2, 'pig', true]]);
});

it.each(['go next', 'Go next.'])('F03 open question: %s moves on and saves nothing', (reply) => {
  const s = session(2, 'bee');
  expect(s.say(reply)).toBe('advance');
  expect(s.saved).toEqual([]);
});

it.each(['what is it, next', '我不知道 下一题', 'help me, what does it mean'])('F03 open question: help %s saves nothing', (reply) => {
  const s = session(2, 'bee');
  s.say(reply);
  expect(s.saved).toEqual([]);
});

const FIRST = [['um, you', 'U'], ['You, you.', 'U'], ['oh, you', 'U'], ['I said you', 'U'], ['um, um, you', 'U'], ['嗯，you you', 'U'],
  ['um, pea', 'P'], ['pea pea', 'P'], ['I said bee', 'B'], ['u u', 'U'], ['oh, I', 'I'],
  ['dee', 'D'], ['gee', 'G'], ['um, double you', 'W']] as const;

it.each(FIRST)('F03 first turn: %s asks about the letter and saves nothing before yes', (heard, letter) => {
  const s = session(1);
  expect(s.say(heard)).toBe(ask(letter));
  expect(s.saved).toEqual([]);
  s.say('yes');
  expect(s.saved).toEqual([[1, letter.toLowerCase(), letter === 'U']]);
});

it('F03 first turn: a two-letter blank keeps its pair of letters', () => {
  const s = session(4);
  s.say('o o');
  expect(s.saved).toEqual([[4, 'oo', true]]);
});
