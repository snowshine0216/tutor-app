import { describe, expect, it } from 'vitest';
import { verifyItem } from './verify';
import type { GradedItem } from './types';

const grade = (question: string, student_answer: string, target: number) => verifyItem({
  question, student_answer, correct_answer: String(target), is_correct: false,
  check: { kind: 'arith', expr: String(target) },
} satisfies GradedItem);

describe('representing the middle number in the photographed example', () => {
  it.each([[14, '7+7'], [19, '9+10']])('accepts an addition expression for %s', { meta: { guards: ['R40.1'], cases: [
    'representing the middle number in the photographed example accepts an addition expression for 14',
    'representing the middle number in the photographed example accepts an addition expression for 19',
  ] } }, (n, answer) => {
    expect(grade(`用加法算式表示${n}`, answer, n)).toMatchObject({ is_correct: true, verified: true, correct_answer: answer });
  });
  it.each([[14, '15-1'], [19, '20−1']])('accepts a subtraction expression for %s', (n, answer) => {
    expect(grade(`用减法算式表示${n}`, answer, n)).toMatchObject({ is_correct: true, verified: true, correct_answer: answer });
  });
  it('accepts the predecessor description and restores it after a reading correction', () => {
    const first = grade('用“□的前一个数”表示14', '16的前一个数', 14);
    expect(first.is_correct).toBe(false);
    expect(verifyItem({ ...first, student_answer: '15的前个数' })).toMatchObject({ is_correct: true, verified: true });
  });
  it('rejects a number or the wrong operation even when its value matches', () => {
    expect(grade('用加法算式表示14', '14', 14).is_correct).toBe(false);
    expect(grade('用加法算式表示14', '15-1', 14).is_correct).toBe(false);
    expect(grade('用减法算式表示14', '7+7', 14).is_correct).toBe(false);
  });
  it('does not compare only the first operand or accept an incorrect expression', () => {
    expect(grade('用加法算式表示14', '14+1', 14).is_correct).toBe(false);
    expect(grade('用减法算式表示14', '15-2', 14).is_correct).toBe(false);
  });
  it('keeps ordinary numeric blanks and word-problem formula relevance separate', () => {
    expect(grade('8+6=', '14', 14).is_correct).toBe(true);
    expect(verifyItem({ question: 'Benny 给 Casey 几个？列式', student_answer: '19+7=26', correct_answer: '19-7=12', is_correct: false, check: { kind: 'equation' } }).is_correct).toBe(false);
  });
});

describe('explicit answer-form contracts', () => {
  it('checks a representation even when the printed prompt only says 照样子', () => {
    expect(verifyItem({ question: '照样子填一填', student_answer: '7+7=14', correct_answer: '14', is_correct: false,
      check: { kind: 'representation', target: '14', form: 'addition' } })).toMatchObject({ is_correct: true, correct_answer: '7+7=14' });
  });
  it('keeps the correction example in the requested form and rejects false equalities', () => {
    const out = grade('用减法算式表示14', '15-2', 14);
    expect(out.correct_answer).toBe('15-1');
    expect(grade('用加法算式表示14', '7+7=15', 14).is_correct).toBe(false);
  });
  it('rejects an impossible target without guessing', () => {
    expect(verifyItem({ question: '照样子', student_answer: '7+7', correct_answer: '14', is_correct: true,
      check: { kind: 'representation', target: '?', form: 'addition' } })).toMatchObject({ suspect: true });
  });
});

it('checks tens and ones using the requested number, independently of the model verdict', () => {
  expect(grade('用“几个十和几个一”表示14', '1个十和4个一', 14)).toMatchObject({ is_correct: true, verified: true });
  expect(grade('用“几个十和几个一”表示14', '1个十和5个一', 14).is_correct).toBe(false);
});
