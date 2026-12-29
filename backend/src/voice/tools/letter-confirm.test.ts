import { expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';
import { relayToolAsk } from './letter-transcript';

// F03: a heard letter name is confirmed as the letter, and graded once.
const blank = (sentence: string, answer: string) =>
  ({ kind: 'fill', sentence, answer, options: [], meaning: '补全单词', prompt: '缺哪个字母？' });
const lesson: KeyedLesson = { id: 'letters', ...parseLesson(JSON.stringify({ subject: 'english', questions: [
  blank('Write the missing letter. s o _ p', 'u'),
  blank('Write the missing letter. _ i g', 'p'),
  blank('Write the missing letter. _ a t', 'c'),
] })) };

const session = (n = 1) => {
  const saved: Array<[number, string, boolean]> = [];
  const kit = readingKit(lesson, { judgeAnswers: true, focus: () => n, onAnswer: (q, answer, v) => saved.push([q, answer, v.right]) });
  const say = (text: string) => {
    const turn = kit.resolveTurn(text, n);
    kit.noteAudioDone();
    return turn.kind === 'reply' ? turn.speak : turn.kind;
  };
  const check = async (answer: string) => {
    const out = (await kit.run([{ callId: answer, name: 'check_answer', args: { n, answer } }]))[0]!.output as Record<string, unknown>;
    relayToolAsk(kit, out, n);
    return out;
  };
  return { say, check, saved };
};

const ask = (letter: string) => `The blank is the letter "${letter}". Right?`;

it.each([[1, 'you', 'U'], [2, 'you', 'U'], [2, 'bee', 'B'], [3, 'sea', 'C']])(
  'F03 question %i asks the same way for %s, right letter or not', { meta: { guards: ['R233.5'], cases: [
    'F03 question 1 asks the same way for you, right letter or not',
    'F03 question 2 asks the same way for you, right letter or not',
    'F03 question 2 asks the same way for bee, right letter or not',
    'F03 question 3 asks the same way for sea, right letter or not',
  ] } }, (n, heard, letter) => {
    const s = session(n);
    expect(s.say(heard)).toBe(ask(letter));
    expect(s.saved).toEqual([]);
  });

it.each(['yes', 'Yes.', 'yes, U', 'Yes, U.', 'yes the letter U', 'U', 'u.', 'the letter U', 'you', 'You.', 'yes, you'])(
  'F03 grades the letter once when the open question hears %s', { meta: { guards: ['R233.6'], cases: [
    'F03 grades the letter once when the open question hears yes',
    'F03 grades the letter once when the open question hears Yes.',
    'F03 grades the letter once when the open question hears yes, U',
    'F03 grades the letter once when the open question hears Yes, U.',
    'F03 grades the letter once when the open question hears yes the letter U',
    'F03 grades the letter once when the open question hears U',
    'F03 grades the letter once when the open question hears u.',
    'F03 grades the letter once when the open question hears the letter U',
    'F03 grades the letter once when the open question hears you',
    'F03 grades the letter once when the open question hears You.',
    'F03 grades the letter once when the open question hears yes, you',
  ] } }, (reply) => {
    const s = session();
    expect(s.say('You.')).toBe(ask('U'));
    expect(s.say(reply)).toContain('Great job');
    expect(s.saved).toEqual([[1, 'u', true]]);
  });

it('F03 saves one real miss as the letter, not the heard word', { meta: { guards: ['R233.7'] } }, () => {
  const s = session(2);
  s.say('bee');
  expect(s.say('yes')).toContain('Not quite');
  s.say('yes');
  expect(s.saved).toEqual([[2, 'b', false]]);
});

it('F03 No reopens the blank with no save, then grades a later letter', { meta: { guards: ['R233.8'] } }, () => {
  const s = session();
  s.say('you');
  expect(s.say('No.')).toBe('Okay. Which letter goes in the blank?');
  expect(s.saved).toEqual([]);
  s.say('u');
  expect(s.saved).toEqual([[1, 'u', true]]);
});

it.each([['a', false], ['soup', true], ['yes, a', false]] as const)('F03 grades the different answer %s as itself', (said, right) => {
  const s = session();
  s.say('you');
  s.say(said);
  expect(s.saved.map((row) => row[2])).toEqual(said === 'soup' ? [true] : []);
  expect(s.saved.map((row) => row[1])).not.toContain('u');
});

it('F03 check_answer names the letter, saves nothing, and a following Yes resolves it once', { meta: { guards: ['R233.9'] } }, async () => {
  const s = session();
  const out = await s.check('you');
  expect(out).toMatchObject({ checked: false, confirm: true });
  expect(out.next).toContain(ask('U'));
  expect(s.saved).toEqual([]);
  expect(s.say('Yes.')).toContain('Great job');
  await s.check('you');
  expect(s.saved).toEqual([[1, 'u', true]]);
});
