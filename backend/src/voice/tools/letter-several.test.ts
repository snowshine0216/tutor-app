import { expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';
import { relayToolAsk } from './letter-transcript';

// F03 round 5: blanks that take several letters, right answers first, and refusals.
const blank = (sentence: string, answer: string, accepted: string[] = []) =>
  ({ kind: 'fill', sentence, answer, accepted, options: [], meaning: '补全单词', prompt: '缺哪个字母？' });
const lesson: KeyedLesson = { id: 'several', ...parseLesson(JSON.stringify({ subject: 'english', questions: [
  blank('Write the missing letters. a _ _ l e', 'pp', ['apple']),
  blank('Write the missing letters. b _ _ k', 'oo', ['book']),
  blank('Write the missing letters. bu__er', 'tt', ['butter']),
  blank('Write the missing letters. h _ _ s e', 'ou', ['house']),
  blank('Write the missing letter. _ i g', 'p'),
  blank('Write the missing letter. _ e a', 't', ['tea']),
  blank('Write the missing letter. _e', 'b', ['be']),
  { kind: 'fill', sentence: 'How are ____?', answer: 'you', options: [], meaning: '问好', prompt: '怎么填？' },
  blank('Write the missing letter. s o _ p', 'u', ['soup']),
] })) };

const session = (n: number, heard?: string) => {
  const saved: Array<[string, boolean]> = [];
  const kit = readingKit(lesson, { judgeAnswers: true, focus: () => n, onAnswer: (_q, answer, v) => saved.push([answer, v.right]) });
  const say = (text: string) => {
    const turn = kit.resolveTurn(text, n);
    kit.noteAudioDone();
    return turn.kind === 'reply' ? turn.speak : turn.kind;
  };
  const check = async (answer: string) => {
    const out = (await kit.run([{ callId: answer, name: 'check_answer', args: { n, answer } }]))[0]!.output as Record<string, unknown>;
    relayToolAsk(kit, out, n); return out;
  };
  if (heard) say(heard);
  return { say, check, saved };
};

const PAIRS = [[1, 'pea', 'P P', 'pp'], [2, 'oh', 'O O', 'oo'], [3, 'tea', 'T T', 'tt']] as const;
const WHICH = 'Tell me like this: the first blank is Z. What is the first missing letter?';
const ask = (letters: string) => `The blanks are the letters "${letters}". Right?`;

it.each(PAIRS)('F03 several: blank %i, the single name %s saves nothing and asks for the letters', { meta: { guards: ['R233.45'], cases: ['F03 several: blank 1, the single name pea saves nothing and asks for the letters', 'F03 several: blank 2, the single name oh saves nothing and asks for the letters', 'F03 several: blank 3, the single name tea saves nothing and asks for the letters'] } }, (n, name) => {
  const s = session(n);
  expect(s.say(name)).toBe(name === 'oh' ? 'And the second one?' : WHICH);
  s.say('yes');
  expect(s.saved).toEqual([]);
});

it.each(PAIRS.flatMap(([n, name, said, key]) => ['', 'it is ', 'yes, ', 'No, '].map((p) => [n, name, p + said, key] as const)))(
  'F03 several: blank %i after %s, %s is graded right', { meta: { guards: ['R233.46'], cases: ['F03 several: blank 1 after pea, P P is graded right', 'F03 several: blank 1 after pea, it is P P is graded right', 'F03 several: blank 1 after pea, yes, P P is graded right', 'F03 several: blank 1 after pea, No, P P is graded right', 'F03 several: blank 2 after oh, O O is graded right', 'F03 several: blank 2 after oh, it is O O is graded right', 'F03 several: blank 2 after oh, yes, O O is graded right', 'F03 several: blank 2 after oh, No, O O is graded right', 'F03 several: blank 3 after tea, T T is graded right', 'F03 several: blank 3 after tea, it is T T is graded right', 'F03 several: blank 3 after tea, yes, T T is graded right', 'F03 several: blank 3 after tea, No, T T is graded right'] } }, (n, name, said, key) => {
    const s = session(n, name);
    s.say(said);
    s.say('yes');
    expect(s.saved).toEqual([[key, true]]);
  });

const checkDirect = (s: ReturnType<typeof session>, heard: string, saved: Array<[string, boolean]>, reply: string | RegExp) => {
  const got = s.say(heard);
  if (reply instanceof RegExp) expect(got).toMatch(reply);
  else expect(got).toBe(reply);
  expect(s.saved).toEqual(saved);
  s.say('yes');
  expect(s.saved).toEqual(saved);
};
it.each([[1, 'pea pea', 'P, P', 'pp', true], [2, 'oh oh', 'O, O', 'oo', true], [3, 'tea tea', 'T, T', 'tt', true],
  [4, 'oh you', 'O, U', 'ou', true], [1, 'bee bee', 'B, B', 'bb', false], [1, 'a a', 'A, A', 'aa', false],
  [2, 'um, oh, oh', 'O, O', 'oo', true], [1, 'double p', 'P, P', 'pp', true], [4, 'oh, oh you', 'O, U', 'ou', true]] as const)(
  'F03 several: blank %i, %s asks about all the letters and one yes grades them once', { meta: { guards: ['R233.47'], cases: ['F03 several: blank 1, pea pea asks about all the letters and one yes grades them once', 'F03 several: blank 2, oh oh asks about all the letters and one yes grades them once', 'F03 several: blank 3, tea tea asks about all the letters and one yes grades them once', 'F03 several: blank 4, oh you asks about all the letters and one yes grades them once', 'F03 several: blank 1, bee bee asks about all the letters and one yes grades them once', 'F03 several: blank 1, a a asks about all the letters and one yes grades them once', 'F03 several: blank 2, um, oh, oh asks about all the letters and one yes grades them once', 'F03 several: blank 1, double p asks about all the letters and one yes grades them once', 'F03 several: blank 4, oh, oh you asks about all the letters and one yes grades them once'] } }, (n, heard, shown, letters, right) => {
    const s = session(n);
    if (heard === 'double p') return checkDirect(s, heard, [[letters, right]], /great job/i);
    if (heard === 'oh, oh you') return checkDirect(s, heard, [], WHICH);
    expect(s.say(heard)).toBe(ask(shown));
    expect(s.saved).toEqual([]);
    s.say('yes');
    s.say('yes');
    expect(s.saved).toEqual([[letters, right]]);
  });

it.each(['P P', 'p p', 'apple', 'a p p l e', 'double p', 'yes, apple', 'no, a p p l e'])(
  'F03 several: the open letters question takes %s as right', { meta: { guards: ['R233.48'], cases: ['F03 several: the open letters question takes P P as right', 'F03 several: the open letters question takes p p as right', 'F03 several: the open letters question takes apple as right', 'F03 several: the open letters question takes a p p l e as right', 'F03 several: the open letters question takes double p as right', 'F03 several: the open letters question takes yes, apple as right', 'F03 several: the open letters question takes no, a p p l e as right'] } }, (reply) => {
    const s = session(1, 'bee bee');
    s.say(reply);
    if (reply === 'double p') s.say('yes');
    expect(s.saved.map((row) => row[1])).toEqual([true]);
  });

it.each(['P P', 'it is P P', 'yes, P P', 'no, P P', 'apple'])('F03 several: check_answer(%s) on an open question records it as right', { meta: { guards: ['R233.49'], cases: ['F03 several: check_answer(P P) on an open question records it as right', 'F03 several: check_answer(it is P P) on an open question records it as right', 'F03 several: check_answer(yes, P P) on an open question records it as right', 'F03 several: check_answer(no, P P) on an open question records it as right', 'F03 several: check_answer(apple) on an open question records it as right'] } }, async (answer) => {
  const s = session(1, 'bee bee');
  await s.check(answer);
  s.say('yes');
  expect(s.saved.map((row) => row[1])).toEqual([true]);
});

it.each(['good', 'pea', 'you', 'let me think'])('F03 several: %s drops the open letters and asks which ones', { meta: { guards: ['R233.50'], cases: ['F03 several: good drops the open letters and asks which ones', 'F03 several: pea drops the open letters and asks which ones', 'F03 several: you drops the open letters and asks which ones', 'F03 several: let me think drops the open letters and asks which ones'] } }, (reply) => {
  const s = session(1, 'bee bee');
  expect(s.say(reply)).toBe(WHICH);
  s.say('yes');
  expect(s.saved).toEqual([]);
});

it.each([['bee', 'No, B.'], ['bee', 'No b'], ['bee', '不，B'], ['bee', '不是，B'], ['bee', 'no, bee'], ['bee', 'no no B']])(
  'F03 refusal: after %s, %s reopens and saves nothing', { meta: { guards: ['R233.56'], cases: ['F03 refusal: after bee, No, B. reopens and saves nothing', 'F03 refusal: after bee, No b reopens and saves nothing', 'F03 refusal: after bee, 不，B reopens and saves nothing', 'F03 refusal: after bee, 不是，B reopens and saves nothing', 'F03 refusal: after bee, no, bee reopens and saves nothing', 'F03 refusal: after bee, no no B reopens and saves nothing'] } }, (heard, reply) => {
    const s = session(5, heard);
    expect(s.say(reply)).toBe('Okay. Which letter goes in the blank?');
    s.say('yes');
    expect(s.saved).toEqual([]);
  });

it.each(['No, B.', 'no, not B'])('F03 refusal: check_answer(%s) closes the question, so yes saves nothing', { meta: { guards: ['R233.58'], cases: ['F03 refusal: check_answer(No, B.) closes the question, so yes saves nothing', 'F03 refusal: check_answer(no, not B) closes the question, so yes saves nothing'] } }, async (answer) => {
  const s = session(5, 'bee');
  expect(await s.check(answer)).toMatchObject({ checked: false, next: 'Okay. Which letter goes in the blank?' });
  s.say('yes');
  expect(s.saved).toEqual([]);
});

it('F03 refusal: check_answer(no, A) asks about A, never the refused B', { meta: { guards: ['R233.59'] } }, async () => {
  const s = session(5, 'bee');
  await s.check('no, A');
  s.say('yes');
  expect(s.saved).toEqual([['a', false]]);
});

it('F03 a tool reply that asks which letter closes the old confirm question', { meta: { guards: ['R233.60'] } }, async () => {
  const s = session(6, 'sea');
  await s.check('let me think');
  s.say('yes');
  expect(s.saved).toEqual([]);
});

it.each([[5, 'bee'], [6, 'sea'], [1, 'bee bee']] as const)('F03 question %i after %s: a questioning yes asks again', { meta: { guards: ['R233.61'], cases: ['F03 question 5 after bee: a questioning yes asks again', 'F03 question 6 after sea: a questioning yes asks again', 'F03 question 1 after bee bee: a questioning yes asks again'] } }, (n, heard) => {
  const s = session(n);
  const question = s.say(heard);
  for (const reply of ['嗯？', 'yes?', '对吗？']) expect(s.say(reply)).toBe(question);
  expect(s.saved).toEqual([]);
});

it.each(['be', 'Be.'])('F03 %s names the letter B', { meta: { guards: ['R233.51'], cases: ['F03 be names the letter B', 'F03 Be. names the letter B'] } }, (heard) => {
  expect(session(5).say(heard)).toBe('The blank is the letter "B". Right?');
});

it('F03 L3: the parent sentence "How are ____?" never turns you into a letter', { meta: { guards: ['R233.65'] } }, () => {
  const s = session(8);
  expect(s.say('you')).toBe('continue'); // no printed key can be checked, so nothing is asked or stored
  expect(s.saved).toEqual([]);
});

it.each(['B, no', 'B no', 'I said no B', '嗯，不是B', 'oh no, B', 'never B', 'bee, no'])('F03 refusal: %s also reopens and saves nothing', { meta: { guards: ['R233.57'], cases: ['F03 refusal: B, no also reopens and saves nothing', 'F03 refusal: B no also reopens and saves nothing', 'F03 refusal: I said no B also reopens and saves nothing', 'F03 refusal: 嗯，不是B also reopens and saves nothing', 'F03 refusal: oh no, B also reopens and saves nothing', 'F03 refusal: never B also reopens and saves nothing', 'F03 refusal: bee, no also reopens and saves nothing'] } }, (reply) => {
  const s = session(5, 'bee');
  expect(s.say(reply)).toBe('Okay. Which letter goes in the blank?');
  s.say('yes');
  expect(s.saved).toEqual([]);
});

it.each([[5, 'bee', 'no'], [5, 'bee', '不是'], [6, 'sea', 'no'], [1, 'bee bee', 'No.']] as const)(
  'F03 refusal: question %i after %s, check_answer(%s) closes the question', { meta: { guards: ['R233.62'], cases: ['F03 refusal: question 5 after bee, check_answer(no) closes the question', 'F03 refusal: question 5 after bee, check_answer(不是) closes the question', 'F03 refusal: question 6 after sea, check_answer(no) closes the question', 'F03 refusal: question 1 after bee bee, check_answer(No.) closes the question'] } }, async (n, heard, answer) => {
    const s = session(n, heard);
    await s.check(answer);
    s.say('yes');
    expect(s.saved).toEqual([]);
  });

it.each(['the P P', 'a p p', 'The P, P', 'a P P'])('F03 the article: %s is P P, on the first turn and on an open question', { meta: { guards: ['R233.66'], cases: ['F03 the article: the P P is P P, on the first turn and on an open question', 'F03 the article: a p p is P P, on the first turn and on an open question', 'F03 the article: The P, P is P P, on the first turn and on an open question', 'F03 the article: a P P is P P, on the first turn and on an open question'] } }, (reply) => {
  const first = session(1);
  first.say(reply);
  expect(first.saved).toEqual([['pp', true]]);
  const open = session(1, 'bee bee');
  open.say(reply);
  open.say('yes');
  expect(open.saved).toEqual([['pp', true]]);
});

it.each([['the B B', 'B, B'], ['a a', 'A, A'], ['the a a', 'A, A']])('F03 the article: %s asks about %s or which letters', { meta: { guards: ['R233.67'], cases: ['F03 the article: the B B asks about B, B or which letters', 'F03 the article: a a asks about A, A or which letters', 'F03 the article: the a a asks about A, A or which letters'] } }, (reply, letters) => {
  expect(session(1).say(reply)).toBe(reply === 'a a' ? ask(letters) : WHICH);
});

it('F03 gap length: "bee" does not fill "_ e", so it is asked about as the letter B', { meta: { guards: ['R233.68'] } }, () => {
  const s = session(7);
  expect(s.say('bee')).toBe('The blank is the letter "B". Right?');
  s.say('yes');
  expect(s.saved).toEqual([['b', true]]);
});

it.each([[1, '好的，it\'s you。', 'U'], [1, '我说 it\'s you。', 'U'], [1, '没错，it\'s you。', 'U']] as const)(
  'F03 mixed: question %i, %s asks about the letter U', { meta: { guards: ['R233.69'], cases: ['F03 mixed: question 1, 好的，it\'s you。 asks about the letter U', 'F03 mixed: question 1, 我说 it\'s you。 asks about the letter U', 'F03 mixed: question 1, 没错，it\'s you。 asks about the letter U'] } }, (_n, heard, letter) => {
    const s = session(9);
    expect(s.say(heard)).toBe(`The blank is the letter "${letter}". Right?`);
    expect(s.saved).toEqual([]);
  });

it('F03 mixed: "我说 a U。" is the right letter with an article, never "aU"', { meta: { guards: ['R233.70'] } }, () => {
  const s = session(9);
  s.say('我说 a U。');
  expect(s.saved).toEqual([['u', true]]);
});

it('F03 mixed: "我说 it\'s O U。" on two blanks is right', { meta: { guards: ['R233.71'] } }, () => {
  const s = session(4);
  s.say('我说 it\'s O U。');
  expect(s.saved).toEqual([['ou', true]]);
});
