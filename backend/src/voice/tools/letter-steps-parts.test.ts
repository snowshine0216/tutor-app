import { describe, expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';
import { transcript } from './letter-transcript';

const CAT = { sentence: 'It is a c _ t.', answer: 'a', accepted: ['cat'], hasNext: true };
const CAT_LAST = { sentence: 'It is a c _ t.', answer: 'a', accepted: ['cat'], hasNext: false };
const HOUSE = { sentence: 'h _ _ s e', answer: 'ou', accepted: ['house'], hasNext: true };
const RIGHT3 = { sentence: 'r _ _ _ t', answer: 'igh', accepted: ['right'], hasNext: true };
const SEE2 = { sentence: 'We s__ a cat.', answer: 'ee', accepted: ['see'], hasNext: true };

const LINE1_AT = (en: string, ex = 'Z') => `Tell me like this: the ${en} blank is ${ex}. What is the ${en} missing letter?`;
const LINE2_AT = (zh: string, ex = 'Z') => `可以这样说：第${zh}个空格里填 ${ex}。你觉得第${zh}个空格里填哪个字母？`;
const OFFER_NEXT = '没关系，我们先做下一题，好吗？';
const OFFER_LAST = '没关系，我们先做到这里，好吗？';
const ASK_MANY = (chs: string) => `The blanks are the letters "${chs}". Right?`;
const WHICH_MANY = 'Which letters are missing? Just tell me the letters.';
const STEP_FIRST = 'What is the first missing letter?';
const NO_FIRST = 'Okay. What is the first missing letter?';

describe('T112b part 2: one letter at a time (B6)', () => {
  it('collects parts in order, supports at-positions, replaces, and fills multi-letter parts', { meta: { guards: ['R310.14'] } }, () => {
    const [ok, pos, wrong, three, rep, mid] = [HOUSE, HOUSE, HOUSE, RIGHT3, HOUSE, HOUSE].map(transcript);
    expect([ok!.say('o').text, ok!.say('u').text]).toEqual(['And the second one?', expect.stringMatching(/great job/i)]);
    expect([pos!.say('the second blank is U').text, pos!.say('o').text]).toEqual([STEP_FIRST, expect.stringMatching(/great job/i)]);
    expect([wrong!.say('a').text, wrong!.say('i').text, wrong!.say('yes').text]).toEqual(['And the second one?', ASK_MANY('A, I'), expect.stringMatching(/not quite/i)]);
    expect([three!.say('i g').text, three!.say('h').text]).toEqual(['And the third one?', expect.stringMatching(/great job/i)]);
    expect([rep!.say('a').text, rep!.say('the first blank is O').text, rep!.say('u').text]).toEqual(['And the second one?', 'And the second one?', expect.stringMatching(/great job/i)]);
    expect([mid!.say('o').text, mid!.say('good').text, mid!.say('dog').text, mid!.say('bad').text]).toEqual(['And the second one?', LINE1_AT('second'), LINE2_AT('二'), OFFER_NEXT]);
    expect(mid!.say('u').text).toMatch(/great job/i);
    expect([ok!.saved(), pos!.saved(), three!.saved(), wrong!.saved()]).toEqual([
      [{ n: 1, answer: 'ou', right: true }], [{ n: 1, answer: 'ou', right: true }],
      [{ n: 1, answer: 'igh', right: true }], [{ n: 1, answer: 'ai', right: false }],
    ]);
  });

  it('handles no, yes, part-with-at, part-without-at, and whole words across steps and open confirm', { meta: { guards: ['R310.15'] } }, () => {
    const [noOpen, edit, restart, whole, noMid, yesMid] = Array.from({ length: 6 }, () => transcript(HOUSE));
    noOpen!.say('a'); noOpen!.say('i');
    expect([noOpen!.say('no').text, noOpen!.say('o').text]).toEqual([NO_FIRST, 'And the second one?']);
    edit!.say('a'); edit!.say('i');
    expect(edit!.say('the second blank is U').text).toBe(ASK_MANY('A, U'));
    expect(edit!.say('the first blank is O').text).toMatch(/great job/i);
    restart!.say('a'); restart!.say('i');
    expect(restart!.say('o').text).toBe('And the second one?');
    expect(restart!.say('u').text).toMatch(/great job/i);
    expect(whole!.say('o').text).toBe('And the second one?');
    expect(whole!.say('house').text).toMatch(/great job/i);
    expect(whole!.saved()).toEqual([{ n: 1, answer: 'house', right: true }]);
    expect([noMid!.say('a').text, noMid!.say('no').text, noMid!.say('o').text]).toEqual(['And the second one?', NO_FIRST, 'And the second one?']);
    expect([yesMid!.say('o').text, yesMid!.say('yes').text]).toEqual(['And the second one?', LINE1_AT('second')]);
    expect(yesMid!.saved()).toEqual([]);
    expect(yesMid!.say('u').text).toMatch(/great job/i);
  });

  it('accepts a single LETTER_NAME only while asking for one letter of a longer blank', { meta: { guards: ['R310.16'] } }, () => {
    const [right, wrong, wrap, l1, noStep, rej, rej2, sea, afterNo, afterNoOpen] = Array.from({ length: 10 }, (_, i) => transcript(i === 7 ? SEE2 : HOUSE));
    expect([right!.say('o').text, right!.say('you').text]).toEqual(['And the second one?', expect.stringMatching(/great job/i)]);
    expect([wrong!.say('a').text, wrong!.say('eye').text, wrong!.say('yes').text]).toEqual(['And the second one?', ASK_MANY('A, I'), expect.stringMatching(/not quite/i)]);
    expect(wrong!.saved()).toEqual([{ n: 1, answer: 'ai', right: false }]);
    wrap!.say('o'); expect(wrap!.say('um, you, please').text).toMatch(/great job/i);
    expect([l1!.say('good').text, l1!.say('oh').text, l1!.say('you').text]).toEqual([LINE1_AT('first'), 'And the second one?', expect.stringMatching(/great job/i)]);
    expect([noStep!.say('you').text, noStep!.saved()]).toEqual([LINE1_AT('first'), []]);
    expect([rej!.say('o').text, rej!.say('um').text, rej!.say('uh').text]).toEqual(['And the second one?', LINE1_AT('second'), LINE2_AT('二')]);
    expect([rej2!.say('o').text, rej2!.say('you?').text, rej2!.say('yes, you').text, rej2!.say('good').text]).toEqual(['And the second one?', LINE1_AT('second'), LINE2_AT('二'), OFFER_NEXT]);
    expect([sea!.say('e').text, sea!.say('sea').text, sea!.saved()]).toEqual(['And the second one?', WHICH_MANY, []]);
    afterNo!.say('a'); expect([afterNo!.say('no').text, afterNo!.say('oh').text, afterNo!.say('you').text]).toEqual([NO_FIRST, 'And the second one?', expect.stringMatching(/great job/i)]);
    afterNoOpen!.say('a'); afterNoOpen!.say('i');
    expect([afterNoOpen!.say('no').text, afterNoOpen!.say('you').text, afterNoOpen!.say('good').text]).toEqual([NO_FIRST, 'And the second one?', LINE1_AT('second')]);
  });
});

describe('T112b part 2: check_answer read-only rules and resets', () => {
  it('only looks for part and unclear, never changes parts/count/offer, never moves on or confirms', { meta: { guards: ['R310.17'] } }, async () => {
    const s = transcript(HOUSE);
    expect((await s.check('o')).text).toBe(LINE1_AT('first'));
    expect((await s.check('good')).text).toBe(LINE1_AT('first'));
    expect(s.say('good').text).toBe(LINE1_AT('first'));
    expect((await s.check('o')).text).toBe(LINE1_AT('first'));
    expect((await s.check('good')).text).toBe(LINE1_AT('first'));
    expect(s.say('dog').text).toBe(LINE2_AT('一'));
    expect((await s.check('good')).text).toBe(LINE2_AT('一'));
    expect(s.say('bad').text).toBe(OFFER_NEXT);
    expect((await s.check('yes')).text).toBe(OFFER_NEXT);
    expect([s.focus(), s.saved()]).toEqual([1, []]);
    const right = transcript(HOUSE);
    expect((await right.check('o u')).text).toContain('她答对了');
    expect(right.saved()).toEqual([{ n: 1, answer: 'ou', right: true }]);
  });

  it('check_answer("no") clears collected letters, but keeps them and the offer while the offer is open', { meta: { guards: ['R310.29'] } }, async () => {
    const [collecting, offered] = [transcript(HOUSE), transcript(HOUSE)];
    collecting.say('o');
    expect((await collecting.check('no')).text).toBe(NO_FIRST);
    expect(collecting.say('u').text).toBe('And the second one?');
    ['o', 'good', 'dog', 'bad'].forEach((said) => offered.say(said));
    expect((await offered.check('no')).text).toBe(LINE1_AT('second'));
    expect(offered.say('u').text).toMatch(/great job/i);
    expect([collecting.saved(), offered.saved()]).toEqual([[], [{ n: 1, answer: 'ou', right: true }]]);
  });

  it('replays spec section 6 examples and clears all state on new question', { meta: { guards: ['R310.18'] } }, () => {
    const [ex1, ex2, ex3] = [transcript(HOUSE), transcript(HOUSE), transcript(CAT_LAST)];
    expect([ex1.say('o').text, ex1.say('u').text]).toEqual(['And the second one?', expect.stringMatching(/great job/i)]);
    expect([ex2.say('oh I see').text, ex2.say('oh I see').text, ex2.saved()]).toEqual([LINE1_AT('first'), LINE2_AT('一'), []]);
    expect([ex3.say('good').text, ex3.say('dog').text, ex3.say('bad').text])
      .toEqual(['Tell me like this: the blank is Z. Which letter goes in the blank?', '可以这样说：空格里填 Z。你觉得空格里填哪个字母？', OFFER_LAST]);
    const lesson: KeyedLesson = { id: 'reset-check', ...parseLesson(JSON.stringify({ subject: 'english', questions: [
      { kind: 'fill', sentence: HOUSE.sentence, answer: HOUSE.answer, accepted: HOUSE.accepted, options: [], meaning: '补全', prompt: '缺哪个字母？' },
      { kind: 'fill', sentence: CAT.sentence, answer: CAT.answer, accepted: CAT.accepted, options: [], meaning: '补全', prompt: '缺哪个字母？' },
    ] })) };
    const kit = readingKit(lesson, { judgeAnswers: true, focus: () => 1 });
    kit.resolveTurn('o', 1); kit.resolveTurn('good', 1); kit.setFocus(1);
    const out = kit.resolveTurn('good', 1);
    expect(out.kind === 'reply' && out.speak).toBe(LINE1_AT('first'));
  });

  it('does not reopen a finished question on a part reply in awaiting_next or finished phase', { meta: { guards: ['R310.22'] } }, () => {
    const q1 = { kind: 'fill', sentence: HOUSE.sentence, answer: HOUSE.answer, accepted: HOUSE.accepted, options: [], meaning: '补全', prompt: '缺哪个字母？' };
    const q2 = { kind: 'fill', sentence: CAT.sentence, answer: CAT.answer, accepted: CAT.accepted, options: [], meaning: '补全', prompt: '缺哪个字母？' };
    const lesson: KeyedLesson = { id: 'finished-part', ...parseLesson(JSON.stringify({ subject: 'english', questions: [q1, q2] })) };
    const run = (l: KeyedLesson, setup: (k: ReturnType<typeof readingKit>) => void, expected: Array<[string, boolean]>) => {
      const saved: Array<[string, boolean]> = [];
      const kit = readingKit(l, { judgeAnswers: true, focus: () => 1, onAnswer: (_q, answer, v) => saved.push([answer, v.right]) });
      setup(kit);
      expect([kit.resolveTurn('o', 1).kind, kit.resolveTurn('oh', 1).kind, saved]).toEqual(['continue', 'continue', expected]);
    };
    run(lesson, (k) => { expect(k.resolveTurn('house', 1).kind).toBe('reply'); k.noteAudioDone(); }, [['house', true]]);
    run(lesson, (k) => { k.resolveTurn('a i', 1); k.noteAudioDone(); k.resolveTurn('yes', 1); k.noteAudioDone(); }, [['ai', false]]);
    run({ ...lesson, questions: [lesson.questions[0]!] }, (k) => { k.resolveTurn('house', 1); k.noteAudioDone(); }, [['house', true]]);
  });
});
