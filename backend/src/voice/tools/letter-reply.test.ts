import { expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';

// F03 follow-up: nothing said while a letter question is open may become a mistake she did not make.
const blank = (sentence: string, answer: string) =>
  ({ kind: 'fill', sentence, answer, options: [], meaning: '补全单词', prompt: '缺哪个字母？' });
const lesson: KeyedLesson = { id: 'replies', ...parseLesson(JSON.stringify({ subject: 'english', questions: [
  blank('Write the missing letter. s o _ p', 'u'),
  blank('Write the missing letter. _ i g', 'p'),
  blank('Write the missing letter. _ a t', 'c'),
] })) };

type Saved = ReadonlyArray<readonly [number, string, boolean]>;
const session = (start: number, heard: string, audioEnds = true) => {
  let focus = start;
  const saved: Array<[number, string, boolean]> = [];
  const kit = readingKit(lesson, { focus: () => focus, onAnswer: (q, answer, v) => saved.push([q, answer, v.right]) });
  const say = (text: string) => {
    const turn = kit.resolveTurn(text, focus);
    if (turn.kind === 'advance') focus = turn.nextN;
    if (audioEnds) kit.noteAudioDone();
    return turn.kind === 'reply' ? turn.speak : turn.kind;
  };
  const check = (answer: string) => kit.run([{ callId: answer, name: 'check_answer', args: { n: focus, answer } }]);
  say(heard);
  return { say, check, saved, focus: () => focus };
};

const ask = (letter: string) => `Do you mean the letter "${letter}"?`;
const B: Saved = [[2, 'b', false]];
const P: Saved = [[2, 'p', true]];

it('F03 um, yes is not a yes beside a hesitation: the same letter is asked again', () => {
  const s = session(2, 'bee');
  expect(s.say('um, yes')).toBe(ask('B'));
  expect(s.saved).toEqual([]);
});

it.each(['Yes, it’s B', "Yes, it's B.", 'yes yes', 'yes I do', 'Yes, I mean B', 'yeah I said bee', 'OK, the letter B', 'sure',
  'yes, B please', '是的，B', '对，是 B', '嗯', '好的，字母 B', 'b b', 'B, B', 'bee bee', 'I mean B', "it's B", 'ya', 'Yea.', 'a B'])(
  'F03 %s confirms the open letter once', (reply) => {
    const s = session(2, 'bee');
    expect(s.say(reply)).toContain('Not quite');
    expect(s.saved).toEqual(B);
    s.say('yes');
    expect(s.saved).toEqual(B);
  });

it.each(['No, P.', 'no P', "no, it's P", '不是，是 P', '不对，P', 'no I mean P', 'nope, the letter P', 'I mean P', 'the letter is P'])(
  'F03 %s grades P as her new answer once', (reply) => {
    const s = session(2, 'bee');
    s.say(reply);
    expect(s.saved).toEqual(P);
    s.say('yes');
    expect(s.saved).toEqual(P);
  });

it.each([
  ['no, pea', 'P', P], ["no, it's pee", 'P', P],
  ['right', 'B', B], ['Correct.', 'B', B], ["that's right", 'B', B], ['I think', 'B', B], ['mm-hmm', 'B', B],
  ['huh?', 'B', B],
] as const)('F03 %s saves nothing and asks about %s until Yes', (reply, letter, afterYes) => {
  const s = session(2, 'bee');
  expect(s.say(reply)).toBe(ask(letter));
  expect(s.saved).toEqual([]);
  s.say('yes');
  expect(s.saved).toEqual(afterYes);
});

it.each(['what', 'maybe', 'stop', 'pardon?', 'yes, a', 'yes soup', 'yes, it is not B', 'maybe B', 'B I think so'])(
  'F03 %s names something else, so it drops the letter and a later Yes saves nothing', (reply) => {
    const s = session(2, 'bee');
    expect(s.say(reply)).toBe('Which letter is missing? Just tell me the letter.');
    s.say('yes');
    expect(s.saved).toEqual([]);
  });

it.each(['no', 'No it isn’t', 'no no', 'no, not B', 'no soup', '不是', '不是 B', 'not B', "it's not B", 'it isn’t'])(
  'F03 %s reopens the blank and a later Yes saves nothing', (reply) => {
    const s = session(2, 'bee');
    expect(s.say(reply)).toBe('Okay, what is your answer?');
    s.say('yes');
    expect(s.saved).toEqual([]);
  });

const MOVES = ['next', 'Next one.', '下一题', '继续', 'go on', 'skip', '好，下一题', 'yes, next'];

it.each(MOVES)('F03 %s moves on without confirming the letter', (reply) => {
  const s = session(2, 'bee');
  expect(s.say(reply)).toBe('advance');
  expect(s.focus()).toBe(3);
  s.say('yes');
  expect(s.saved).toEqual([]);
});

it.each(['继续', 'next'])('F03 a repeated final %s moves only once', (reply) => {
  const s = session(1, 'you', false);
  s.say(reply);
  expect(s.say(reply)).toBe('ignore');
  expect(s.focus()).toBe(2);
  expect(s.saved).toEqual([]);
});

it.each(MOVES)('F03 %s on the last question saves nothing', (reply) => {
  const s = session(3, 'sea');
  expect(s.say(reply)).toBe('That was the last question!');
  s.say('yes');
  expect(s.saved).toEqual([]);
});

it.each([['you you', 'you'], ['u u', 'you'], ['U, U', 'you'], ['yes, U U', 'you']])(
  'F03 the repeated letter %s confirms once', (reply, heard) => {
    const s = session(1, heard);
    s.say(reply);
    s.say('yes');
    expect(s.saved).toEqual([[1, 'u', true]]);
  });

it.each([['Repeat please', []], ['before 是什么意思', []], ['我不知道', []]] as const)(
  'F03 %s saves nothing, and a later yes saves nothing either', (reply, afterYes) => {
    const s = session(2, 'bee');
    s.say(reply);
    expect(s.saved).toEqual([]);
    s.say('yes');
    expect(s.saved).toEqual(afterYes);
  });

it.each(['bee', 'b', 'yes, B', "yes, it's B", 'I mean B'])(
  'F03 a repeated check_answer(%s) never confirms by itself', async (answer) => {
    const s = session(2, 'um');
    await s.check('bee');
    await s.check(answer);
    expect(s.saved).toEqual([]);
    s.say('yes');
    expect(s.saved).toEqual(B);
  });

it('F03 check_answer(maybe B) drops the open letter, so a later yes saves nothing', async () => {
  const s = session(2, 'um');
  await s.check('bee');
  await s.check('maybe B');
  s.say('yes');
  expect(s.saved).toEqual([]);
});

it('F03 check_answer(no, P) records the right answer and drops the refused B', async () => {
  const s = session(2, 'um');
  await s.check('bee');
  await s.check('no, P');
  s.say('yes');
  expect(s.saved).toEqual(P);
});
