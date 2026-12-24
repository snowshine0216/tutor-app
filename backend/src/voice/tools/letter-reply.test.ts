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

const ask = (letter: string) => `The blank is the letter "${letter}". Right?`;
const B: Saved = [[2, 'b', false]];
const P: Saved = [[2, 'p', true]];

it('F03 um, yes is not a yes beside a hesitation: the same letter is asked again', { meta: { guards: ['R233.142'] } }, () => {
  const s = session(2, 'bee');
  expect(s.say('um, yes')).toBe(ask('B'));
  expect(s.saved).toEqual([]);
});

it.each(['Yes, it’s B', "Yes, it's B.", 'yes yes', 'yes I do', 'Yes, I mean B', 'yeah I said bee', 'OK, the letter B', 'sure',
  'yes, B please', '是的，B', '对，是 B', '嗯', '好的，字母 B', 'b b', 'B, B', 'bee bee', 'I mean B', "it's B", 'ya', 'Yea.', 'a B'])(
  'F03 %s confirms the open letter once', { meta: { guards: ['R233.11'], cases: ['F03 Yes, it’s B confirms the open letter once', 'F03 Yes, it\'s B. confirms the open letter once', 'F03 yes yes confirms the open letter once', 'F03 yes I do confirms the open letter once', 'F03 Yes, I mean B confirms the open letter once', 'F03 yeah I said bee confirms the open letter once', 'F03 OK, the letter B confirms the open letter once', 'F03 sure confirms the open letter once', 'F03 yes, B please confirms the open letter once', 'F03 是的，B confirms the open letter once', 'F03 对，是 B confirms the open letter once', 'F03 嗯 confirms the open letter once', 'F03 好的，字母 B confirms the open letter once', 'F03 b b confirms the open letter once', 'F03 B, B confirms the open letter once', 'F03 bee bee confirms the open letter once', 'F03 I mean B confirms the open letter once', 'F03 it\'s B confirms the open letter once', 'F03 ya confirms the open letter once', 'F03 Yea. confirms the open letter once', 'F03 a B confirms the open letter once'] } }, (reply) => {
    const s = session(2, 'bee');
    const repeats = ['b b', 'B, B', 'bee bee', 'I mean B', "it's B", 'a B'].includes(reply);
    if (repeats) {
      expect(s.say(reply)).toBe(reply === 'a B' ? 'Which letter is missing? Just tell me the letter.' : ask('B'));
      expect(s.saved).toEqual([]);
      return;
    }
    expect(s.say(reply)).toContain('Not quite');
    expect(s.saved).toEqual(B);
    s.say('yes');
    expect(s.saved).toEqual(B);
  });

it.each(['No, P.', 'no P', "no, it's P", '不是，是 P', '不对，P', 'no I mean P', 'nope, the letter P', 'I mean P', 'the letter is P'])(
  'F03 %s grades P as her new answer once', { meta: { guards: ['R233.12'], cases: ['F03 No, P. grades P as her new answer once', 'F03 no P grades P as her new answer once', 'F03 no, it\'s P grades P as her new answer once', 'F03 不是，是 P grades P as her new answer once', 'F03 不对，P grades P as her new answer once', 'F03 no I mean P grades P as her new answer once', 'F03 nope, the letter P grades P as her new answer once', 'F03 I mean P grades P as her new answer once', 'F03 the letter is P grades P as her new answer once'] } }, (reply) => {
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
] as const)('F03 %s saves nothing and asks about %s until Yes', { meta: { guards: ['R233.13'], cases: ['F03 no, pea saves nothing and asks about P until Yes', 'F03 no, it\'s pee saves nothing and asks about P until Yes', 'F03 right saves nothing and asks about B until Yes', 'F03 Correct. saves nothing and asks about B until Yes', 'F03 that\'s right saves nothing and asks about B until Yes', 'F03 I think saves nothing and asks about B until Yes', 'F03 mm-hmm saves nothing and asks about B until Yes', 'F03 huh? saves nothing and asks about B until Yes'] } }, (reply, letter, afterYes) => {
  const s = session(2, 'bee');
  const yeses = ['right', 'Correct.', "that's right"].includes(reply);
  if (yeses) {
    expect(s.say(reply)).toContain('Not quite');
    expect(s.saved).toEqual(afterYes);
    return;
  }
  expect(s.say(reply)).toBe(reply === 'I think' ? 'Which letter is missing? Just tell me the letter.' : ask(letter));
  expect(s.saved).toEqual([]);
  s.say('yes');
  expect(s.saved).toEqual(reply === 'I think' ? [] : afterYes);
});

it.each(['what', 'maybe', 'stop', 'pardon?', 'yes, a', 'yes soup', 'yes, it is not B', 'maybe B', 'B I think so'])(
  'F03 %s names something else, so it drops the letter and a later Yes saves nothing', { meta: { guards: ['R233.102'], cases: ['F03 what names something else, so it drops the letter and a later Yes saves nothing', 'F03 maybe names something else, so it drops the letter and a later Yes saves nothing', 'F03 stop names something else, so it drops the letter and a later Yes saves nothing', 'F03 pardon? names something else, so it drops the letter and a later Yes saves nothing', 'F03 yes, a names something else, so it drops the letter and a later Yes saves nothing', 'F03 yes soup names something else, so it drops the letter and a later Yes saves nothing', 'F03 yes, it is not B names something else, so it drops the letter and a later Yes saves nothing', 'F03 maybe B names something else, so it drops the letter and a later Yes saves nothing', 'F03 B I think so names something else, so it drops the letter and a later Yes saves nothing'] } }, (reply) => {
    const s = session(2, 'bee');
    expect(s.say(reply)).toBe(reply === 'yes, a' ? 'The blank is the letter "A". Right?' : 'Which letter is missing? Just tell me the letter.');
    s.say('yes');
    expect(s.saved).toEqual(reply === 'yes, a' ? [[2, 'a', false]] : []);
  });

it.each(['no', 'No it isn’t', 'no no', 'no, not B', 'no soup', '不是', '不是 B', 'not B', "it's not B", 'it isn’t'])(
  'F03 %s reopens the blank and a later Yes saves nothing', { meta: { guards: ['R233.14'], cases: ['F03 no reopens the blank and a later Yes saves nothing', 'F03 No it isn’t reopens the blank and a later Yes saves nothing', 'F03 no no reopens the blank and a later Yes saves nothing', 'F03 no, not B reopens the blank and a later Yes saves nothing', 'F03 no soup reopens the blank and a later Yes saves nothing', 'F03 不是 reopens the blank and a later Yes saves nothing', 'F03 不是 B reopens the blank and a later Yes saves nothing', 'F03 not B reopens the blank and a later Yes saves nothing', 'F03 it\'s not B reopens the blank and a later Yes saves nothing', 'F03 it isn’t reopens the blank and a later Yes saves nothing'] } }, (reply) => {
    const s = session(2, 'bee');
    expect(s.say(reply)).toBe('Okay. Which letter goes in the blank?');
    s.say('yes');
    expect(s.saved).toEqual([]);
  });

const MOVES = ['next', 'Next one.', '下一题', '继续', 'go on', 'skip', '好，下一题', 'yes, next'];

it.each(MOVES)('F03 %s moves on without confirming the letter', { meta: { guards: ['R233.15'], cases: ['F03 next moves on without confirming the letter', 'F03 Next one. moves on without confirming the letter', 'F03 下一题 moves on without confirming the letter', 'F03 继续 moves on without confirming the letter', 'F03 go on moves on without confirming the letter', 'F03 skip moves on without confirming the letter', 'F03 好，下一题 moves on without confirming the letter', 'F03 yes, next moves on without confirming the letter'] } }, (reply) => {
  const s = session(2, 'bee');
  expect(s.say(reply)).toBe('advance');
  expect(s.focus()).toBe(3);
  s.say('yes');
  expect(s.saved).toEqual([]);
});

it.each(['继续', 'next'])('F03 a repeated final %s moves only once', { meta: { guards: ['R233.16'], cases: ['F03 a repeated final 继续 moves only once', 'F03 a repeated final next moves only once'] } }, (reply) => {
  const s = session(1, 'you', false);
  s.say(reply);
  expect(s.say(reply)).toBe('ignore');
  expect(s.focus()).toBe(2);
  expect(s.saved).toEqual([]);
});

it.each(MOVES)('F03 %s on the last question saves nothing', { meta: { guards: ['R233.17'], cases: ['F03 next on the last question saves nothing', 'F03 Next one. on the last question saves nothing', 'F03 下一题 on the last question saves nothing', 'F03 继续 on the last question saves nothing', 'F03 go on on the last question saves nothing', 'F03 skip on the last question saves nothing', 'F03 好，下一题 on the last question saves nothing', 'F03 yes, next on the last question saves nothing'] } }, (reply) => {
  const s = session(3, 'sea');
  expect(s.say(reply)).toBe('That was the last question!');
  s.say('yes');
  expect(s.saved).toEqual([]);
});

it.each([['you you', 'you'], ['u u', 'you'], ['U, U', 'you'], ['yes, U U', 'you']])(
  'F03 the repeated letter %s confirms once', { meta: { guards: ['R233.18'], cases: ['F03 the repeated letter you you confirms once', 'F03 the repeated letter u u confirms once', 'F03 the repeated letter U, U confirms once', 'F03 the repeated letter yes, U U confirms once'] } }, (reply, heard) => {
    const s = session(1, heard);
    s.say(reply);
    s.say('yes');
    expect(s.saved).toEqual([[1, 'u', true]]);
  });

it.each([['Repeat please', []], ['before 是什么意思', []], ['我不知道', []]] as const)(
  'F03 %s saves nothing, and a later yes saves nothing either', { meta: { guards: ['R233.19'], cases: ['F03 Repeat please saves nothing, and a later yes saves nothing either', 'F03 before 是什么意思 saves nothing, and a later yes saves nothing either', 'F03 我不知道 saves nothing, and a later yes saves nothing either'] } }, (reply, afterYes) => {
    const s = session(2, 'bee');
    s.say(reply);
    expect(s.saved).toEqual([]);
    s.say('yes');
    expect(s.saved).toEqual(afterYes);
  });

it.each(['bee', 'b', 'yes, B', "yes, it's B", 'I mean B'])(
  'F03 a repeated check_answer(%s) never confirms by itself', { meta: { guards: ['R233.20'], cases: ['F03 a repeated check_answer(bee) never confirms by itself', 'F03 a repeated check_answer(b) never confirms by itself', 'F03 a repeated check_answer(yes, B) never confirms by itself', 'F03 a repeated check_answer(yes, it\'s B) never confirms by itself', 'F03 a repeated check_answer(I mean B) never confirms by itself'] } }, async (answer) => {
    const s = session(2, 'um');
    await s.check('bee');
    await s.check(answer);
    expect(s.saved).toEqual([]);
    s.say('yes');
    expect(s.saved).toEqual(B);
  });

it('F03 check_answer(maybe B) drops the open letter, so a later yes saves nothing', { meta: { guards: ['R233.103'] } }, async () => {
  const s = session(2, 'um');
  await s.check('bee');
  await s.check('maybe B');
  s.say('yes');
  expect(s.saved).toEqual([]);
});

it('F03 check_answer(no, P) records the right answer and drops the refused B', { meta: { guards: ['R233.63'] } }, async () => {
  const s = session(2, 'um');
  await s.check('bee');
  await s.check('no, P');
  s.say('yes');
  expect(s.saved).toEqual(P);
});
