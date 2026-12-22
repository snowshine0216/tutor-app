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

  it('a number the question already shows is an operand, not the answer (T53c live run: 8 good hints were removed)', () => {
    expect(givesAnswer('一共 4 个，去掉 2 个，还剩几个？', '2', '□ + 2 = 4')).toBe(false);
    expect(givesAnswer('先算10减7得几，再把个位的4加上去。', '7', '算一算：14 - 7 = □')).toBe(false);
    expect(givesAnswer('从 4 开始往前数 2 下。', '2', '●●●● 去掉 ●● 还剩几个？')).toBe(false); // ●● is the number 2
    expect(givesAnswer('8-4=4，4 分成 2 和 2，给 2 个。', '2', '第一行有 8 个●，第二行有 4 个●。移几个一样多？')).toBe(true);
    expect(givesAnswer('7 + 7 = 14，所以是 14。', '14', '7 + 7 = □')).toBe(true);
  });

  it('P3 review #11: saying the answer outright gives it, even when the question shows the same number', () => {
    expect(givesAnswer('答案是 4。', '4', '□ + 4 = 8')).toBe(true);
    expect(givesAnswer('填 4 就对了。', '4', '8 - □ = 4')).toBe(true);
    expect(givesAnswer('结果是 4 哦。', '4', '8 - □ = 4')).toBe(true);
    expect(givesAnswer('4 个加几个是 8？', '4', '□ + 4 = 8')).toBe(false);
  });

  it('P3 review #11: full-width digits and signs count; a step number (第1步) is no answer', () => {
    expect(givesAnswer('所以是 ８。', '8')).toBe(true);
    expect(givesAnswer('5＋3＝8', '5+3=8')).toBe(true);
    expect(givesAnswer('第1步：先看个位。', '1')).toBe(false);
  });

  it('an empty answer or hint gives nothing', () => {
    expect(givesAnswer('', '3')).toBe(false);
    expect(givesAnswer('3', '')).toBe(false);
  });
});

describe('withoutAnswerHints (T53c, parent 2026-12-12): she never sees the answer as a hint', () => {
  it('removes each hint that gives the answer and keeps the others', { meta: { guards: ['R30.2'] } }, () => {
    expect(withoutAnswerHints({ answer: '2', hint_zh: '8-4=4，4 分成 2 和 2，给 2 个。', hint_en: 'How many more does row 1 have?' }))
      .toEqual({ answer: '2', hint_en: 'How many more does row 1 have?' });
    expect(withoutAnswerHints({ answer: '2', hint_zh: '先算多几个，再分一半。' })).toEqual({ answer: '2', hint_zh: '先算多几个，再分一半。' });
    const operand = { answer: '2', q_zh: '□ + 2 = 4', q_en: '□ + 2 = 4', hint_zh: '一共 4 个，去掉 2 个，还剩几个？', hint_en: '4 in all, take away 2.' };
    expect(withoutAnswerHints(operand)).toEqual(operand);
    const dots = { answer: '2', q_zh: '●●●● 去掉 ●● 还剩几个？', q_en: 'How many are left?', hint_en: 'Count back 2 from 4.' };
    expect(withoutAnswerHints(dots)).toEqual(dots); // one question in two languages: the dots are its operands in both
    expect(withoutAnswerHints({ answer: '14', q_zh: '7 + 7 = □', q_en: '7 + 7 = □', hint_en: 'So it is 14.' })).not.toHaveProperty('hint_en');
  });
});


describe('T57 X3-10/C3-3: the answer has the same meaning in other hint spellings', () => {
  it.each([
    ['一共是 ●●●●●。', '5', '2 + 3 = □'],
    ['答案是十三。', '13', '8 + 5 = □'],
    ['答案是两。', '2', '□ + 2 = 4'],
    ['□ 里是 4。', '4', '8 - □ = 4'],
    ['不是 >，是 <。', '<', '9 ○ 10'],
    ['填 >，别填 <。', '>', '8 ○ 3 + 3'],
    ['所以是四。', '4', '8 - □ = 4'],
  ])('detects %s', (hint, answer, question) => expect(givesAnswer(hint, answer, question)).toBe(true));
  it.each([
    ['用 > 还是 <？比一比。', '<', '9 ○ 10'],
    ['Use > or <. Compare the two sides.', '<', '9 ○ 10'],
    ['两边一样多吗？比一比。', '2', '8 - 6 = □'],
    ['先数一数，再想一想。', '1', '4 - 3 = □'],
    ['一共四个，去掉两个，还剩几个？', '2', '□ + 2 = 4'],
    ['第一步：先看个位。', '1', '9 + 2 = □'],
    ['看看 ●● 和 ●●● 哪组多？', '2', '●● 与 ●●● 比一比'],
  ])('keeps useful guidance %s', (hint, answer, question) => expect(givesAnswer(hint, answer, question)).toBe(false));
});

describe('T57: grouping instructions from the stored practice set', () => {
  it.each([
    '先用●一对一对地比一比，多出来的要怎么分？',
    '先算小明比小红多几个？多出来的要分成两份，一份是几？',
  ])('keeps a prompt about how to group objects: %s', (hint) => {
    expect(givesAnswer(hint, '1')).toBe(false);
  });
  it('still catches an explicit quantity of one, in words or dots', () => {
    expect(givesAnswer('答案是一份。', '1')).toBe(true);
    expect(givesAnswer('还剩 ●。', '1')).toBe(true);
  });
});
