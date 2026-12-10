import { describe, it, expect } from 'vitest';
import { readingKey, disagreements } from './compare';

const item = (n: number, question: string, student_answer: string) => ({ n, question, student_answer });

describe('readingKey (what the model read, normalized)', () => {
  it.each([
    ['十三', '13'], [' 13 ', '13'], ['＞', '>'], ['大于', '>'], ['Cat.', 'cat'], ['a  pple', 'apple'],
  ])('%s reads the same as %s', (a, b) => expect(readingKey(a)).toBe(readingKey(b)));
  it('keeps different symbols apart', () => expect(readingKey('>')).not.toBe(readingKey('<')));
  it('keeps different numbers apart', () => expect(readingKey('12')).not.toBe(readingKey('13')));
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
  it('flags items one column missed, numbering by position when n is absent', () => {
    const a = { ok: true, items: [{ question: 'x', student_answer: '1' }, { question: 'y', student_answer: '2' }] };
    const b = { ok: true, items: [{ question: 'x', student_answer: '1' }] };
    expect(disagreements([a, b])).toEqual([2]);
  });
});
