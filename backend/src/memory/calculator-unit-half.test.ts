import { describe, expect, it } from 'vitest';
import { calculatorConflict } from './calculator';

const halfAnswers = [
  '7分半',
  '7个半',
  '7 元半',
  '7(分半)',
  '7（分半）',
  '7(个半)',
  '7（元半）',
  '7半个',
  '7(半个)',
  '7（半）',
  '7块半',
  '7分钟半',
];

const validUnitAnswers = [
  '7个',
  '7元',
  '7 元',
  '7(元)',
  '7（个）',
  '7分钟',
  '7cm',
  '7 kg',
  '7（m）',
];

describe('F157.55 calculator UNIT rejects 半 anywhere', () => {
  it('refuses answers containing 半 anywhere in the unit for 3+4=', { meta: { guards: ['R406.1'] } }, () => {
    for (const answer of halfAnswers) {
      expect(
        calculatorConflict({ subject: 'math', question: '3+4=', student: answer, correct: '7', right: true }, 'right'),
        `student ${answer}`,
      ).toBe(true);
      expect(
        calculatorConflict({ subject: 'math', question: '3+4=', student: '7', correct: answer, right: true }, 'right'),
        `correct ${answer}`,
      ).toBe(true);
    }
  });

  it('keeps accepting valid units and rejecting bare 半/分/十/点', () => {
    for (const answer of validUnitAnswers) {
      expect(
        calculatorConflict({ subject: 'math', question: '3+4=', student: answer, correct: '7', right: true }, 'right'),
        `valid ${answer}`,
      ).toBe(false);
    }
    for (const nonUnit of ['7分', '7十', '7点', '7半']) {
      expect(
        calculatorConflict({ subject: 'math', question: '3+4=', student: nonUnit, correct: '7', right: true }, 'right'),
        `non-unit ${nonUnit}`,
      ).toBe(true);
    }
  });
});
