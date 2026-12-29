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
  ])('keeps useful guidance %s', (hint, answer, question) => expect(givesAnswer(hint, answer, question)).toBe(false));
  it('removes a hint that names the answer dots outside an operand', () => {
    expect(givesAnswer('看看 ●● 和 ●●● 哪组多？', '2', '●● 与 ●●● 比一比')).toBe(true);
  });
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

const kept = [
  ['题目里的两部分是什么？要用加法还是减法？', '2', '有 5 只小鸟，飞走了 3 只，还剩几只？'],
  ['题目里有哪两个部分？要用加法还是减法？', '2', '有 5 只小鸟，飞走了 3 只，还剩几只？'],
  ['飞走的是一部分，要用加法还是减法？', '1', '有 5 只小鸟，飞走了 4 只，还剩几只？'],
  ['两部分是什么？要加还是减？', '2', '妈妈有 5 个苹果，3 个给了小朋友，还剩几个？'],
  ['为什么只给多出来的一半？', '1', '哥哥有 6 颗糖，弟弟有 4 颗糖，哥哥给弟弟几颗就一样多？'],
  ['这题要算两步，先算哪一步？', '2', '5 + 3 - 6 = □'],
  ['这题要算两步，先算哪一步？', '1', '5 + 3 - 7 = □'],
  ['要分两步算，先算什么？', '2', '5 + 3 - 6 = □'],
] as const;
const removed = [
  ['答案是两部分。', '2', '可以分成几部分？'],
  ['分成两部分，要加还是减？', '2', '可以分成几部分？'],
  ['它是一部分，用加法还是减法？', '1', '这个图形有几部分？'],
  ['一条线分成两部分，用加法还是减法？', '2', '一条线把正方形分成 □ 部分。'],
  ['分成两部分，用加法还是减法？', '2', 'The line cuts the shape into ___ parts.'],
  ['切一刀，分成两部分。', '2', '蛋糕切一刀，可以分成几份？'],
  ['剪一刀，就有两部分。', '2', '剪一刀，绳子变成几段？'],
  ['中间画一条线，就有两部分。', '2', '这个图形可以分成几部分？'],
  ['要算两步，先算哪一步？', '2', '这题要算几步？'],
  ['要算两步，先算哪一步？', '2', 'How many steps do you need?'],
  ['要算两步。', '2', '5 + 3 - 6 = □'],
  ['向前走两步，先算一算。', '2', '小兔走到第 5 格，还差几格？'],
  ['找一找，哪两个是圆形？', '2', '图里有几个圆形？'],
  ['看一看，哪一个是圆形？', '1', '图里有几个圆形？'],
  ['哪两只是红色的？', '2', 'How many birds are red?'],
  ['给两人就够了。', '2', '几个人有糖？'],
  ['为什么两人各拿一半？', '2', '6 颗糖，每人 3 颗，可以分给几名学生？'],
  ['6 颗糖，两人各 3 颗，正好分完。', '2', '有 6 颗糖，每人分 3 颗，可以分给几个小朋友？'],
  ['是两半，也就是两。', '2', '分成几半？'],
  ['给一个就一样多。', '1', '给几个就一样多？'],
  ['多 2 颗，它的一半是 1 颗。', '1', '小明有 3 颗糖，小红有 1 颗，小明给小红几颗就一样多？'],
  ['多 2 颗，一半就是一颗。', '1', '小明有 3 颗糖，小红有 1 颗，小明给小红几颗就一样多？'],
  ['多 2 颗，一半是 ●。', '1', '小明有 3 颗糖，小红有 1 颗，小明给小红几颗就一样多？'],
  ['拿出多的一半，给 1 颗。', '1', '小明有 3 颗糖，小红有 1 颗，小明给小红几颗就一样多？'],
  ['两部分一样多，都是两个，用加法还是减法？', '2', '4 个苹果，妹妹吃了 2 个，还剩几个？'],
  ['先算哪一步？再写 1。', '1', '5 + 3 - 7 = □'],
  ['分成两份，每份 3 个。', '2', '6 个苹果，每袋 3 个，可以装几袋？'],
] as const;
const outcome = ([hint, answer, question]: readonly [string, string, string]) =>
  [hint, 'hint_zh' in withoutAnswerHints({ answer, q_zh: question, hint_zh: hint })];

describe('T156: hints that ask about the parts, the steps or the reason are kept', () => {
  it('KEEP: a hint about the parts, the steps or half stays', { meta: { guards: ['R366.18'] } }, () => {
    expect(kept.map(outcome)).toEqual(kept.map(([hint]) => [hint, true]));
  });
  it('KEEP: two parts may be the answer when the question asks how many equal shares', { meta: { guards: ['R366.21'] } }, () => {
    const hint = '6 个分成两部分，每部分 3 个，用加法还是减法？';
    const shares = ['6 个苹果，每袋 3 个，可以装几袋？', '6 个苹果，3 个装一袋，可以装几袋？', '6 个苹果平均分，3 个一组，有几组？', '6 apples, 3 in each bag. How many bags?', 'Put 6 apples in groups of 3. How many groups?'];
    expect(shares.map(q => givesAnswer(hint, '2', q))).toEqual(shares.map(() => true));
    expect(givesAnswer('题目里的两部分是什么？要用加法还是减法？', '2', '有 5 只小鸟，飞走了 3 只，还剩几只？')).toBe(false);
    const split = '6 个分成两部分，用加法还是减法？';
    const questions = [
      '6 个苹果，3 个放一盘，要用几盘？', '6 个人坐船，3 人坐一条，要几条船？',
      '6 朵花，3 朵扎一束，能扎几束？', '6 元钱，3 元买一本，可以买几本？',
      '剩下的 6 个，3 个装一袋，可以装几袋？', '6 apples, 3 fit in a bag. How many bags?',
      '6 kids, 3 to a boat. How many boats?', '6 cm of string, 3 cm for a piece. How many pieces?',
      'There are 6 apples left. How many bags can you fill?',
      'How many bags can you fill with the apples that are left?',
    ];
    expect(questions.map(q => outcome([split, '2', q]))).toEqual(questions.map(() => [split, false]));
  });
  it('KEEP: a hint that states the number is still removed', { meta: { guards: ['R366.19'] } }, () => {
    expect(removed.map(outcome)).toEqual(removed.map(([hint]) => [hint, false]));
  });
  it('KEEP: a count asked in only one language, or no question at all, keeps the strict rule', { meta: { guards: ['R366.20'] } }, () => {
    const parts = { answer: '2', q_zh: '看图回答。', q_en: 'How many equal parts are there?', hint_zh: '有两部分，要加还是减？' };
    expect(withoutAnswerHints(parts)).not.toHaveProperty('hint_zh');
    expect(givesAnswer('有两部分，要加还是减？', '2')).toBe(true);
    expect(givesAnswer('要算两步，先算哪一步？', '2')).toBe(true);
  });
});
