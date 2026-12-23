import { describe, it, expect } from 'vitest';
import { readingKey, disagreements } from './compare';

const item = (n: number, question: string, student_answer: string) => ({ n, question, student_answer });

describe('readingKey (what the model read, normalized)', () => {
  it.each([
    ['十三', '13'], [' 13 ', '13'], ['＞', '>'], ['大于', '>'], ['Cat.', 'cat'], ['a  pple', 'apple'],
  ])('%s reads the same as %s', (a, b) => expect(readingKey(a)).toBe(readingKey(b)));
  it('keeps different symbols apart', () => expect(readingKey('>')).not.toBe(readingKey('<')));
  it('keeps different numbers apart', () => expect(readingKey('12')).not.toBe(readingKey('13')));
  it('v0.6.1 (R63): a list of numbers reads the same with spaces, commas or 、 between them', { meta: { guards: ['R63.4'] } }, () => {
    expect(readingKey('9 10 11 12 13')).toBe(readingKey('9,10,11,12,13'));
    expect(readingKey('9、10，11')).toBe(readingKey('9 10 11'));
    expect(readingKey('9 10')).not.toBe(readingKey('910'));
  });
});

describe('disagreements across Lab columns', () => {
  it('is empty with fewer than two successful columns', () => {
    expect(disagreements([{ ok: true, items: [item(1, '8+5=', '12')] }, { ok: false }])).toEqual([]);
  });
  it('flags items whose answer readings differ', () => {
    const a = { ok: true, items: [item(1, '8+5=', '12'), item(4, '9 ○ 6+4', '>')] };
    const b = { ok: true, items: [item(1, '8 + 5 =', '十二'), item(4, '9○6+4', '<')] };
    expect(disagreements([a, b])).toEqual([4]);
  });
  it('flags items whose question readings differ', () => {
    const a = { ok: true, items: [item(1, '8+5=', '13')] };
    const b = { ok: true, items: [item(1, '8+6=', '13')] };
    expect(disagreements([a, b])).toEqual([1]);
  });
  it('T51b: compares a word problem step by step (the 算式 rows of two models, then their 答 rows)', () => {
    const a = { ok: true, items: [item(1, 'q', '15-6=9'), item(1, 'q', '9'), item(2, 'r', '5')] };
    const b = { ok: true, items: [item(1, 'q', '15-7=9'), item(1, 'q', '9'), item(2, 'r', '5')] }; // the 算式 differs, the 答 agrees
    expect(disagreements([a, b])).toEqual([1]);
    expect(disagreements([a, { ok: true, items: [item(1, 'q', '15-6=9'), item(1, 'q', '9'), item(2, 'r', '5')] }])).toEqual([]);
  });
  it('flags items one column missed, numbering by position when n is absent', () => {
    const a = { ok: true, items: [{ question: 'x', student_answer: '1' }, { question: 'y', student_answer: '2' }] };
    const b = { ok: true, items: [{ question: 'x', student_answer: '1' }] };
    expect(disagreements([a, b])).toEqual([2]);
  });
  it('T57 (X3-7): two models that list the steps in opposite orders agree when they read the same', () => {
    const step = (part: string, a: string) => ({ n: 1, part, question: 'q', student_answer: a });
    expect(disagreements([{ ok: true, items: [step('算式', '15-6=9'), step('答', '9')] }, { ok: true, items: [step('答', '9'), step('算式', '15-6=9')] }])).toEqual([]);
    expect(disagreements([{ ok: true, items: [step('算式', '15-6=9'), step('答', '9')] }, { ok: true, items: [step('答', '8'), step('算式', '15-6=9')] }])).toEqual([1]);
  });
});
