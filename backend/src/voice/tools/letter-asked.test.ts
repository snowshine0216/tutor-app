import { describe, expect, it } from 'vitest';
import { transcript } from './letter-transcript';

const CAT = { sentence: 'It is a c _ t.', answer: 'a', accepted: ['cat'], evidence: 'cat', hasNext: true };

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
    s.noteBotTurn('我听到了The blank is the letter "B". Right?');
    expect(s.say('yes').text).toMatch(/not quite/i);
    expect(s.saved()).toEqual([{ n: 1, answer: 'b', right: false }]);
  });
});
