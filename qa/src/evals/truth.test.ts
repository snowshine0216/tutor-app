import { describe, expect, it } from 'vitest';
import { calculatorMark, truthErrors } from './truth';

const good = {
  case: 's01-add',
  subject: 'math',
  image: 's01-add.png',
  title: '加法',
  tags: ['blank'],
  skipped: [4],
  items: [
    { n: 1, question: '8 + 5 =', answer: '13', mark: 'right', check: { kind: 'arith', expr: '8+5' } },
    { n: 2, question: '7 + 6 =', answer: '12', mark: 'wrong', check: { kind: 'arith', expr: '7+6' } },
    { n: 3, question: '9 ○ 6 + 4', answer: '<', mark: 'right', check: { kind: 'compare', left: '9', right: '6+4' } },
    { n: 5, question: '9 + 9 =', answer: '', mark: 'blank', check: { kind: 'arith', expr: '9+9' } },
  ],
};
const withItem = (i: number, over: object) => ({ ...good, items: good.items.map((it, k) => (k === i ? { ...it, ...over } : it)) });

describe('truthErrors: the shape of a synthetic case\'s truth.json', () => {
  it('accepts a well-formed math case', () => {
    expect(truthErrors(good)).toEqual([]);
  });

  it('names missing or mistyped fields', () => {
    expect(truthErrors({ ...good, case: undefined, items: 'x' })).toEqual(['case must be like s01-name', 'items must be a non-empty list']);
    expect(truthErrors(null)).toEqual(['truth must be an object']);
    expect(truthErrors({ ...good, subject: 'art' })).toEqual(['subject must be math, chinese or english']);
    expect(truthErrors({ ...good, tags: ['nope'] })).toEqual(['unknown tag nope']);
    expect(truthErrors(withItem(0, { mark: 'ok' }))).toEqual(['item 1: mark must be right, wrong or blank']);
  });

  it('requires the image to be named after the case', () => {
    expect(truthErrors({ ...good, image: 'other.png' })).toEqual(['image must be s01-add.png']);
  });

  it('refuses a repeated item and a skipped question that is also graded', () => {
    expect(truthErrors({ ...good, items: [...good.items, good.items[0]] })).toEqual(['item 1 appears twice']);
    expect(truthErrors({ ...good, skipped: [2] })).toEqual(['question 2 is both skipped and graded']);
  });

  it('allows one question to have two blanks when each has its own part', () => {
    const parts = [
      { n: 1, part: '算式', question: '还剩几个？', answer: '16-7=9', mark: 'right', check: { kind: 'equation' } },
      { n: 1, part: '答', question: '还剩几个？', answer: '9', mark: 'right', check: { kind: 'arith', expr: '16-7' } },
    ];
    expect(truthErrors({ ...good, tags: ['word-problem'], skipped: [], items: parts })).toEqual([]);
  });

  it('a blank answer is marked blank, and only a blank answer is', () => {
    expect(truthErrors(withItem(3, { mark: 'wrong' }))).toEqual(['item 5: an empty answer is marked blank']);
    expect(truthErrors(withItem(0, { mark: 'blank' }))).toEqual(['item 1: only an empty answer is marked blank']);
  });
});

describe('truthErrors: a math mark must agree with the calculator (the generator cannot mislabel a case)', () => {
  it('refuses a right mark on a wrong sum, and a wrong mark on a right comparison', () => {
    expect(truthErrors(withItem(1, { mark: 'right' }))).toEqual(['item 2: marked right, but the calculator says wrong']);
    expect(truthErrors(withItem(2, { mark: 'wrong' }))).toEqual(['item 3: marked wrong, but the calculator says right']);
  });

  it('requires a check on every math item, and one the calculator can compute', () => {
    expect(truthErrors(withItem(0, { check: undefined }))).toEqual(['item 1: a math item needs a calculator check']);
    expect(truthErrors(withItem(0, { check: { kind: 'arith', expr: '8+' } }))).toEqual(['item 1: the calculator cannot compute its check']);
  });

  it.each([{ kind: 'arith', expr: '8+' }, { kind: 'compare', left: '9', right: '6+' }, { kind: 'none' }])('T57 X3-15: a blank still needs a computable check (%j)', (check) => {
    expect(truthErrors(withItem(3, { check }))).toEqual(['item 5: the calculator cannot compute its check']);
  });

  it('leaves 语文 marks to the case author (no calculator)', () => {
    const chinese = { ...good, case: 's06-pinyin', image: 's06-pinyin.png', subject: 'chinese', tags: ['pinyin'], skipped: [],
      items: [{ n: 1, question: '给“大”注音', answer: 'dā', mark: 'wrong' }] };
    expect(truthErrors(chinese)).toEqual([]);
  });
});

describe('calculatorMark', () => {
  it('marks sums, comparisons, Chinese numerals and her own equation', () => {
    expect(calculatorMark({ answer: '13', check: { kind: 'arith', expr: '8+5' } })).toBe('right');
    expect(calculatorMark({ answer: '十三', check: { kind: 'arith', expr: '13' } })).toBe('right');
    expect(calculatorMark({ answer: '>', check: { kind: 'compare', left: '9', right: '6+4' } })).toBe('wrong');
    expect(calculatorMark({ answer: '16-7=8', check: { kind: 'equation' } })).toBe('wrong');
    expect(calculatorMark({ answer: '', check: { kind: 'arith', expr: '1+1' } })).toBe('blank');
    expect(calculatorMark({ answer: '3', check: { kind: 'none' } })).toBeNull();
  });
});
