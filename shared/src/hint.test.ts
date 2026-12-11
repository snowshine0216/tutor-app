import { describe, expect, it } from 'vitest';
import { givesAnswer, withoutAnswerHints } from './hint';

describe('givesAnswer: does a hint (or a sentence) give the answer?', () => {
  it('a number counts only standalone', () => {
    expect(givesAnswer('所以是 18。', '18')).toBe(true);
    expect(givesAnswer('9+9=18', '18')).toBe(true);
    expect(givesAnswer('先算 9+1=10，再加 8。', '18')).toBe(false);
    expect(givesAnswer('118 or 1.8', '18')).toBe(false);
  });

  it('a formula counts however it is spaced', () => {
    expect(givesAnswer('算式是 16 + 4 = 20。', '16+4=20')).toBe(true);
  });

  it('an English word counts as a whole word, in any case', () => {
    expect(givesAnswer('Red is the colour of apples.', 'red')).toBe(true);
    expect(givesAnswer('It is covered in snow.', 'red')).toBe(false);
  });

  it('a comparison sign counts only when the hint names that sign alone', () => {
    expect(givesAnswer('9 < 10，所以填 <。', '<')).toBe(true);
    expect(givesAnswer('用 > 还是 <？比一比。', '<')).toBe(false);
    expect(givesAnswer('两边都是 8，填 =。', '=')).toBe(true);
    expect(givesAnswer('先算 5+3=8，再比一比。', '=')).toBe(false); // a calculation's "=" is not the answer
  });

  it('a Chinese character or word is not judged (大 in 大的数在左边 is no answer)', () => {
    expect(givesAnswer('大的数在左边。', '大')).toBe(false);
  });

  it('an empty answer or hint gives nothing', () => {
    expect(givesAnswer('', '3')).toBe(false);
    expect(givesAnswer('3', '')).toBe(false);
  });
});

describe('withoutAnswerHints (T53c, parent 2026-12-12): she never sees the answer as a hint', () => {
  it('removes each hint that gives the answer and keeps the others', () => {
    expect(withoutAnswerHints({ answer: '2', hint_zh: '8-4=4，4 分成 2 和 2，给 2 个。', hint_en: 'How many more does row 1 have?' }))
      .toEqual({ answer: '2', hint_en: 'How many more does row 1 have?' });
    expect(withoutAnswerHints({ answer: '2', hint_zh: '先算多几个，再分一半。' })).toEqual({ answer: '2', hint_zh: '先算多几个，再分一半。' });
  });
});
