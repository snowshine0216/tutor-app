import { describe, expect, it } from 'vitest';
import { askedLetters } from './letter-rule-judge';
import { transcript } from './letter-transcript';

const CAT = { sentence: 'It is a c _ t.', answer: 'a', accepted: ['cat'], evidence: 'cat', hasNext: true };
const MID_LINES = [
  'I don’t think the blank is the letter "B". Right?',
  'It is false that the blank is the letter "B". Right?',
  'Okay, so the blank is the letter "B". Right?',
  '我不觉得the blank is the letter "B". Right?',
];

const TOLERATED_LINES = [
  'The blank is the letter "B". Right',
  'the blank is the letter B. right?',
  'The blank is the letter “B”. Right?',
  'Hmm. “The blank is the letter “B”. Right?”',
];

describe('Part 2: a yes only counts for the question the tutor really asked', () => {
  it('re-asks when yes follows check_answer without a model line', async () => {
    const s = transcript(CAT);
    await s.check('b');
    expect(s.say('yes').text).toBe('The blank is the letter "B". Right?');
    expect(s.saved()).toEqual([]);
    expect(s.say('yes').text).toMatch(/not quite/i);
    expect(s.saved()).toEqual([{ n: 1, answer: 'b', right: false }]);
  });

  it('re-asks when the model says an unrelated line after check_answer', async () => {
    const s = transcript(CAT);
    await s.check('b');
    s.noteBotTurn('Shall we do the next one?');
    expect(s.say('yes').text).toBe('The blank is the letter "B". Right?');
    expect(s.saved()).toEqual([]);
  });

  it('re-asks when the model asks about a different letter after check_answer', async () => {
    const s = transcript(CAT);
    await s.check('b');
    s.noteBotTurn('The blank is the letter "D". Right?');
    expect(s.say('yes').text).toBe('The blank is the letter "B". Right?');
    expect(s.saved()).toEqual([]);
  });

  it('re-asks when the model paraphrases the question after check_answer', async () => {
    const s = transcript(CAT);
    await s.check('b');
    s.noteBotTurn('Do you mean the letter B?');
    expect(s.say('yes').text).toBe('The blank is the letter "B". Right?');
    expect(s.saved()).toEqual([]);
  });

  it('re-asks when the model mentions the letter in another question after check_answer', async () => {
    const s = transcript(CAT);
    await s.check('b');
    s.noteBotTurn('You said "B". Do you need help?');
    expect(s.say('yes').text).toBe('The blank is the letter "B". Right?');
    expect(s.saved()).toEqual([]);
  });

  it('saves on yes when the model finishes with the exact question after check_answer', async () => {
    const s = transcript(CAT);
    await s.check('b');
    s.noteBotTurn('Okay! The blank is the letter "B". Right?');
    expect(s.say('yes').text).toMatch(/not quite/i);
    expect(s.saved()).toEqual([{ n: 1, answer: 'b', right: false }]);
  });

  it('re-asks when an explicit empty lastBotText overrides the remembered line', () => {
    const s = transcript(CAT);
    expect(s.say('b').text).toBe('The blank is the letter "B". Right?');
    expect(s.say('yes', '').text).toBe('The blank is the letter "B". Right?');
    expect(s.saved()).toEqual([]);
  });

  it('re-asks when a spoken question is followed by a partial new line', () => {
    const s = transcript(CAT);
    expect(s.say('b').text).toBe('The blank is the letter "B". Right?');
    s.noteBotTurn('Wait, let me');
    expect(s.say('yes').text).toBe('The blank is the letter "B". Right?');
    expect(s.saved()).toEqual([]);
  });

  it('re-asks when Chinese follows the exact question after check_answer', async () => {
    const s = transcript(CAT);
    await s.check('b');
    s.noteBotTurn('The blank is the letter "B". Right? 你要跳过吗？');
    expect(s.say('yes').text).toBe('The blank is the letter "B". Right?');
    expect(s.saved()).toEqual([]);
  });

  it('saves on yes when Chinese precedes the exact question without a space', async () => {
    const s = transcript(CAT);
    await s.check('b');
    s.noteBotTurn('我听到了。The blank is the letter "B". Right?');
    expect(s.say('yes').text).toMatch(/not quite/i);
    expect(s.saved()).toEqual([{ n: 1, answer: 'b', right: false }]);
  });

  it.each(MID_LINES)('re-asks when the question is not its own sentence: %s', { meta: { guards: ['R272.3'], cases: [
    'Part 2: a yes only counts for the question the tutor really asked re-asks when the question is not its own sentence: I don’t think the blank is the letter "B". Right?',
    'Part 2: a yes only counts for the question the tutor really asked re-asks when the question is not its own sentence: It is false that the blank is the letter "B". Right?',
    'Part 2: a yes only counts for the question the tutor really asked re-asks when the question is not its own sentence: Okay, so the blank is the letter "B". Right?',
    'Part 2: a yes only counts for the question the tutor really asked re-asks when the question is not its own sentence: 我不觉得the blank is the letter "B". Right?',
  ] } }, async (line) => {
    const s = transcript(CAT);
    await s.check('b');
    s.noteBotTurn(line);
    expect(s.say('yes').text).toBe('The blank is the letter "B". Right?');
    expect(s.saved()).toEqual([]);
  });

  it('saves on yes when another sentence ends before the exact question', { meta: { guards: ['R272.6'] } }, async () => {
    const s = transcript(CAT);
    await s.check('b');
    s.noteBotTurn('Hmm. The blank is the letter "B". Right?');
    expect(s.say('yes').text).toMatch(/not quite/i);
    expect(s.saved()).toEqual([{ n: 1, answer: 'b', right: false }]);
  });

  it.each(TOLERATED_LINES)('saves on yes for tolerated wording: %s', async (line) => {
    const s = transcript(CAT);
    await s.check('b');
    s.noteBotTurn(line);
    expect(s.say('yes').text).toMatch(/not quite/i);
    expect(s.saved()).toEqual([{ n: 1, answer: 'b', right: false }]);
  });

  it('checks 32,000 full stops plus Wait in linear time under 50 ms', { meta: { guards: ['R273.5'] } }, async () => {
    const s = transcript(CAT);
    await s.check('b');
    const line = `${'.'.repeat(32_000)}Wait`;
    s.noteBotTurn(line);
    const t0 = performance.now();
    const reply = s.say('yes').text;
    const elapsed = performance.now() - t0;
    expect(reply).toBe('The blank is the letter "B". Right?');
    expect(s.saved()).toEqual([]);
    expect(elapsed).toBeLessThan(50);
    const j0 = performance.now();
    expect(askedLetters(line)).toBeUndefined();
    expect(performance.now() - j0).toBeLessThan(50);
  });
});
