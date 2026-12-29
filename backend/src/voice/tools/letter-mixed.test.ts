import { expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';
import { relayToolAsk } from './letter-transcript';

// F03 round 7: with a letter question open, the English of a mixed reply is read like an English reply.
const blank = (sentence: string, answer: string, accepted: string[] = []) =>
  ({ kind: 'fill', sentence, answer, accepted, options: [], meaning: '补全单词', prompt: '缺哪个字母？' });
const lesson: KeyedLesson = { id: 'mixed', ...parseLesson(JSON.stringify({ subject: 'english', questions: [
  blank('Write the missing letter. s o _ p', 'u', ['soup']),
  blank('Write the missing letter. _ i g', 'p'),
] })) };

const session = (n: number, heard: string) => {
  const saved: Array<[string, boolean]> = [];
  const kit = readingKit(lesson, { judgeAnswers: true, focus: () => n, onAnswer: (_q, answer, v) => saved.push([answer, v.right]) });
  const say = (text: string) => {
    const turn = kit.resolveTurn(text, n);
    kit.noteAudioDone();
    return turn.kind === 'reply' ? turn.speak : turn.kind;
  };
  const check = async (answer: string) => {
    const out = (await kit.run([{ callId: answer, name: 'check_answer', args: { n, answer } }]))[0]!.output;
    relayToolAsk(kit, out, n);
    return out;
  };
  say(heard);
  return { say, check, saved };
};

it.each(['我说 it\'s you。', '应该是 you', '老师 you', '那个 you', '就是 you', '没错 you', '对，you'])(
  'F03 open mixed: after bee, %s asks about U, never the old B', { meta: { guards: ['R233.74'], cases: [
    'F03 open mixed: after bee, 我说 it\'s you。 asks about U, never the old B',
    'F03 open mixed: after bee, 应该是 you asks about U, never the old B',
    'F03 open mixed: after bee, 老师 you asks about U, never the old B',
    'F03 open mixed: after bee, 那个 you asks about U, never the old B',
    'F03 open mixed: after bee, 就是 you asks about U, never the old B',
    'F03 open mixed: after bee, 没错 you asks about U, never the old B',
    'F03 open mixed: after bee, 对，you asks about U, never the old B',
  ] } }, (reply) => {
    const s = session(1, 'bee');
    expect(s.say(reply)).toBe('The blank is the letter "U". Right?');
    s.say('yes');
    expect(s.saved).toEqual([['u', true]]);
  });

it.each(['我们老师说 you', 'you 可以吗'])('F03 open mixed: after bee, %s asks which letter or asks about missing U', { meta: { guards: ['R233.75'], cases: [
  'F03 open mixed: after bee, 我们老师说 you asks which letter or asks about missing U',
  'F03 open mixed: after bee, you 可以吗 asks which letter or asks about missing U',
] } }, (reply) => {
  const s = session(1, 'bee');
  if (reply === 'you 可以吗') {
    expect(s.say(reply)).toBe('The blank is the letter "U". Right?');
    expect(s.saved).toEqual([]);
    return;
  }
  expect(s.say(reply)).toBe('Tell me like this: the blank is Z. Which letter goes in the blank?');
  s.say('yes');
  expect(s.saved).toEqual([]);
});

it.each(['不是 you', '我说 you，不是 bee', 'B 错了', '别填 B', '对，it is not B'])(
  'F03 open mixed refusal: after bee, %s never saves B', { meta: { guards: ['R233.76'], cases: [
    'F03 open mixed refusal: after bee, 不是 you never saves B',
    'F03 open mixed refusal: after bee, 我说 you，不是 bee never saves B',
    'F03 open mixed refusal: after bee, B 错了 never saves B', 'F03 open mixed refusal: after bee, 别填 B never saves B',
    'F03 open mixed refusal: after bee, 对，it is not B never saves B',
  ] } }, (reply) => {
    const s = session(1, 'bee');
    s.say(reply);
    s.say('yes');
    expect(s.saved).toEqual([]);
  });

it.each(['不是 you', '我说 you，不是 bee'])('F03 open mixed refusal: check_answer(%s) never saves B', { meta: { guards: ['R233.77'], cases: [
  'F03 open mixed refusal: check_answer(不是 you) never saves B',
  'F03 open mixed refusal: check_answer(我说 you，不是 bee) never saves B',
] } }, async (answer) => {
  const s = session(1, 'bee');
  await s.check(answer);
  s.say('yes');
  expect(s.saved).toEqual([]);
});

it('F03 open mixed: check_answer(老师 you) asks about U instead of B', { meta: { guards: ['R233.78'] } }, async () => {
  const s = session(1, 'bee');
  await s.check('老师 you');
  s.say('yes');
  expect(s.saved).toEqual([['u', true]]);
});

it('F03 open mixed: the letter asked about inside "就是B" re-asks once', { meta: { guards: ['R233.79'] } }, () => {
  const s = session(2, 'bee');
  expect(s.say('就是B')).toBe('The blank is the letter "B". Right?');
  expect(s.saved).toEqual([]);
});
