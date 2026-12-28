import { describe, expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';

const fill = (sentence: string, answer: string) =>
  ({ kind: 'fill', sentence, answer, options: [], meaning: '补全单词', prompt: '填什么词？' });

const makeLesson = (questions: ReturnType<typeof fill>[]): KeyedLesson => ({
  id: 'contraction-confirm',
  ...parseLesson(JSON.stringify({ subject: 'english', questions })),
});

const openSession = async (
  questions: ReturnType<typeof fill>[],
  startN: number,
  opener: string,
  via: 'speech' | 'tool',
) => {
  const saved: Array<[number, string, boolean]> = [];
  const lesson = makeLesson(questions);
  const kit = readingKit(lesson, { judgeAnswers: true, focus: () => startN, onAnswer: (n, answer, v) => saved.push([n, answer, v.right]) });
  if (via === 'speech') {
    const expected = opener === '嗯, dog'
      ? 'Did you say "dog"? Please tell me your answer clearly.'
      : 'You mentioned more than one answer—which single one do you choose?';
    expect(kit.resolveTurn(opener, startN)).toEqual({ kind: 'reply', speak: expected });
  } else {
    const out = (await kit.run([{ callId: 'c1', name: 'check_answer', args: { n: startN, answer: opener } }]))[0]!.output as Record<string, unknown>;
    expect(out.confirm).toBe(true);
  }
  const say = (text: string) => kit.resolveTurn(text, startN);
  return { say, saved };
};

const TWO_Q = [fill("It's a ____.", 'cat'), fill('I ____ a girl.', 'am')];
const ONE_Q = [fill("It's a ____.", 'cat')];

const CLEAR_YES = ['yes', 'yeah', 'yep', 'yup', 'ok', 'okay', 'sure', '好', '好的', '要', '行', '嗯', '对', '是的', '可以', 'yes, please', '好的，please'];
const MOVE_ON = ['next', 'next one', 'go on', '继续', '下一题', 'yes, next', '好的，请继续'];
const ASK_AGAIN = ['I understand', 'got it', 'understand', '懂了', '明白', '明白了', '知道了', 'yes？', '好的？'];
const QUESTION_MARKS = ['yes?', 'yes⁇', 'yes⁈', 'yes⁉', 'yes‽'];

const TABLE_CASES: readonly (readonly [via: 'speech' | 'tool', kind: 'yes' | 'skip' | 'ask', reply: string])[] = [
  ...(['speech', 'tool'] as const).flatMap((via) => [
    ...CLEAR_YES.map((reply) => [via, 'yes', reply] as const),
    ...MOVE_ON.map((reply) => [via, 'skip', reply] as const),
    ...ASK_AGAIN.map((reply) => [via, 'ask', reply] as const),
  ]),
];

describe('contraction confirm: only clear yes saves', () => {
  it.each(TABLE_CASES)('%s -> %s: %s', { meta: { guards: ['R273.1'], cases: [
    'contraction confirm: only clear yes saves speech -> yes: yes', 'contraction confirm: only clear yes saves speech -> yes: yeah', 'contraction confirm: only clear yes saves speech -> yes: yep', 'contraction confirm: only clear yes saves speech -> yes: yup', 'contraction confirm: only clear yes saves speech -> yes: ok', 'contraction confirm: only clear yes saves speech -> yes: okay', 'contraction confirm: only clear yes saves speech -> yes: sure', 'contraction confirm: only clear yes saves speech -> yes: 好', 'contraction confirm: only clear yes saves speech -> yes: 好的', 'contraction confirm: only clear yes saves speech -> yes: 要', 'contraction confirm: only clear yes saves speech -> yes: 行',
    'contraction confirm: only clear yes saves speech -> yes: 嗯', 'contraction confirm: only clear yes saves speech -> yes: 对', 'contraction confirm: only clear yes saves speech -> yes: 是的', 'contraction confirm: only clear yes saves speech -> yes: 可以', 'contraction confirm: only clear yes saves speech -> yes: yes, please', 'contraction confirm: only clear yes saves speech -> yes: 好的，please', 'contraction confirm: only clear yes saves speech -> skip: next', 'contraction confirm: only clear yes saves speech -> skip: next one', 'contraction confirm: only clear yes saves speech -> skip: go on', 'contraction confirm: only clear yes saves speech -> skip: 继续', 'contraction confirm: only clear yes saves speech -> skip: 下一题',
    'contraction confirm: only clear yes saves speech -> skip: yes, next', 'contraction confirm: only clear yes saves speech -> skip: 好的，请继续', 'contraction confirm: only clear yes saves speech -> ask: I understand', 'contraction confirm: only clear yes saves speech -> ask: got it', 'contraction confirm: only clear yes saves speech -> ask: understand', 'contraction confirm: only clear yes saves speech -> ask: 懂了', 'contraction confirm: only clear yes saves speech -> ask: 明白', 'contraction confirm: only clear yes saves speech -> ask: 明白了', 'contraction confirm: only clear yes saves speech -> ask: 知道了', 'contraction confirm: only clear yes saves speech -> ask: yes？', 'contraction confirm: only clear yes saves speech -> ask: 好的？',
    'contraction confirm: only clear yes saves tool -> yes: yes', 'contraction confirm: only clear yes saves tool -> yes: yeah', 'contraction confirm: only clear yes saves tool -> yes: yep', 'contraction confirm: only clear yes saves tool -> yes: yup', 'contraction confirm: only clear yes saves tool -> yes: ok', 'contraction confirm: only clear yes saves tool -> yes: okay', 'contraction confirm: only clear yes saves tool -> yes: sure', 'contraction confirm: only clear yes saves tool -> yes: 好', 'contraction confirm: only clear yes saves tool -> yes: 好的', 'contraction confirm: only clear yes saves tool -> yes: 要', 'contraction confirm: only clear yes saves tool -> yes: 行',
    'contraction confirm: only clear yes saves tool -> yes: 嗯', 'contraction confirm: only clear yes saves tool -> yes: 对', 'contraction confirm: only clear yes saves tool -> yes: 是的', 'contraction confirm: only clear yes saves tool -> yes: 可以', 'contraction confirm: only clear yes saves tool -> yes: yes, please', 'contraction confirm: only clear yes saves tool -> yes: 好的，please', 'contraction confirm: only clear yes saves tool -> skip: next', 'contraction confirm: only clear yes saves tool -> skip: next one', 'contraction confirm: only clear yes saves tool -> skip: go on', 'contraction confirm: only clear yes saves tool -> skip: 继续', 'contraction confirm: only clear yes saves tool -> skip: 下一题',
    'contraction confirm: only clear yes saves tool -> skip: yes, next', 'contraction confirm: only clear yes saves tool -> skip: 好的，请继续', 'contraction confirm: only clear yes saves tool -> ask: I understand', 'contraction confirm: only clear yes saves tool -> ask: got it', 'contraction confirm: only clear yes saves tool -> ask: understand', 'contraction confirm: only clear yes saves tool -> ask: 懂了', 'contraction confirm: only clear yes saves tool -> ask: 明白', 'contraction confirm: only clear yes saves tool -> ask: 明白了', 'contraction confirm: only clear yes saves tool -> ask: 知道了', 'contraction confirm: only clear yes saves tool -> ask: yes？', 'contraction confirm: only clear yes saves tool -> ask: 好的？',
  ] } }, async (via, kind, reply) => {
    const s = await openSession(TWO_Q, 1, '嗯, dog', via);
    const out = s.say(reply);
    if (kind === 'yes') {
      expect(out.kind).toBe('reply');
      expect(s.saved).toEqual([[1, 'dog', false]]);
      return;
    }
    expect(s.saved).toEqual([]);
    if (kind === 'skip') {
      expect(out.kind).toBe('advance');
      expect(out).toMatchObject({ nextN: 2 });
      return;
    }
    expect(out).toEqual({ kind: 'reply', speak: 'Did you say "dog"? Please tell me your answer clearly.' });
    s.say('yes');
    expect(s.saved).toEqual([[1, 'dog', false]]);
  });

  it.each(MOVE_ON)('last question move-on saves nothing and closes confirm: %s', async (reply) => {
    const s = await openSession(ONE_Q, 1, '嗯, dog', 'speech');
    expect(s.say(reply)).toEqual({ kind: 'reply', speak: 'That was the last question!' });
    expect(s.saved).toEqual([]);
    expect(s.say('yes')).toEqual({ kind: 'reply', speak: 'What is your answer?' });
    expect(s.saved).toEqual([]);
  });

  it.each(QUESTION_MARKS)('saves nothing for questioned reply: %s', { meta: { guards: ['R273.2'], cases: ['contraction confirm: only clear yes saves saves nothing for questioned reply: yes?', 'contraction confirm: only clear yes saves saves nothing for questioned reply: yes⁇', 'contraction confirm: only clear yes saves saves nothing for questioned reply: yes⁈', 'contraction confirm: only clear yes saves saves nothing for questioned reply: yes⁉', 'contraction confirm: only clear yes saves saves nothing for questioned reply: yes‽'] } }, async (reply) => {
    const s = await openSession(TWO_Q, 1, '嗯, dog', 'speech');
    s.say(reply);
    expect(s.saved).toEqual([]);
  });

  it('keeps decline and ambiguous confirm unchanged', async () => {
    const dec = await openSession(TWO_Q, 1, '嗯, dog', 'speech');
    expect(dec.say('no')).toEqual({ kind: 'reply', speak: 'Okay, what is your answer?' });
    expect(dec.saved).toEqual([]);
    const amb = await openSession(TWO_Q, 1, 'dog or cat', 'speech');
    expect(amb.say('next')).toEqual({
      kind: 'reply',
      speak: 'You mentioned more than one answer—which single one do you choose?',
    });
    expect(amb.saved).toEqual([]);
  });

  it('keeps other whole-word questions unchanged (`I ____ a girl.`, `big dog`, `next`)', () => {
    const saved: Array<[number, string, boolean]> = [];
    const lesson = makeLesson([fill('I ____ a girl.', 'am'), fill("It's a ____.", 'cat')]);
    const kit = readingKit(lesson, { judgeAnswers: true, focus: () => 1, onAnswer: (n, answer, v) => saved.push([n, answer, v.right]) });
    expect(kit.resolveTurn('big dog', 1)).toEqual({
      kind: 'reply',
      speak: 'Did you say "big dog"? Please tell me your answer clearly.',
    });
    expect(saved).toEqual([]);
    expect(kit.resolveTurn('next', 1).kind).toBe('reply');
    expect(saved).toEqual([[1, 'big dog', false]]);
  });

  it('asks nothing and saves nothing on yes after "um, is that right?"', { meta: { guards: ['R274.2'] } }, () => {
    const saved: Array<[number, string, boolean]> = [];
    const lesson = makeLesson(TWO_Q);
    const kit = readingKit(lesson, { judgeAnswers: true, focus: () => 1, onAnswer: (n, answer, v) => saved.push([n, answer, v.right]) });
    expect(kit.resolveTurn('um, is that right?', 1)).toEqual({ kind: 'continue' });
    expect(kit.resolveTurn('yes', 1)).toEqual({ kind: 'reply', speak: 'What is your answer?' });
    expect(saved).toEqual([]);
  });
});
