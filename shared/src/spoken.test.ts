import { describe, it, expect } from 'vitest';
import { numberWord, spokenDeep, spokenNumbers } from './spoken';

describe('spokenNumbers (D59, R70): numbers inside English text are spoken in English', () => {
  it('H2 (R70): "8 cards" becomes "eight cards", whole numbers 0–100', { meta: { guards: ['R70.1'] } }, () => {
    expect(spokenNumbers('Tom has 8 cards.')).toBe('Tom has eight cards.');
    expect(spokenNumbers('There are 15 birds and 0 cats.')).toBe('There are fifteen birds and zero cats.');
    expect(spokenNumbers('I have 21 pens, you have 40, she has 100.')).toBe('I have twenty-one pens, you have forty, she has one hundred.');
    expect(spokenNumbers('What is 3 + 5?')).toBe('What is three + five?');
  });
  it('H2 (R70): leaves Chinese text, text without words, big numbers, times, decimals, ordinals and joined forms alone', { meta: { guards: ['R70.2'] } }, () => {
    ['小明有 8 张卡片', '8 cards 是什么意思', '8+5=', '3 + 5 = ___', 'It is 7:30.', 'It costs 2.5 yuan.', 'the 1st one', 'about 250 cm',
      'It is 8cm long.', 'What is 8-3?', 'Page 1/2'].forEach((t) => expect(spokenNumbers(t)).toBe(t));
  });
  it('numberWord spells 0–100', () => {
    expect([0, 7, 13, 20, 38, 99, 100].map(numberWord)).toEqual(['zero', 'seven', 'thirteen', 'twenty', 'thirty-eight', 'ninety-nine', 'one hundred']);
  });
  it('spokenDeep spells every string of a value and keeps keys, numbers and the input unchanged', () => {
    const v = { n: 3, question: 'How many? 8 cards and 2 cards.', options: ['10 cards', '6 cards'], next: '按原文读', nested: [{ q: 'I am 7.' }] };
    const before = JSON.stringify(v);
    expect(spokenDeep(v)).toEqual({ n: 3, question: 'How many? eight cards and two cards.', options: ['ten cards', 'six cards'], next: '按原文读', nested: [{ q: 'I am seven.' }] });
    expect(JSON.stringify(v)).toBe(before);
    expect(spokenDeep(null)).toBeNull();
  });
});

it('R83 speaks English answer lines as blank while retaining the printed question', { meta: { guards: ['R83.1'] } }, () => {
  const input = { sentence:'Dan is my ___.' };
  expect(spokenDeep(input).sentence).toBe('Dan is my blank.');
  expect(input.sentence).toBe('Dan is my ___.');
});
