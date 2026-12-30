import { describe, expect, it } from 'vitest';
import { calculatorConflict } from './calculator';

const NUMS = ['', '1. ', '1、', '12. ', '① ', '①', '(1) ', '（1）', '2) '] as const;
const SUMS: ReadonlyArray<readonly [string, string]> = [
  ['3+4', '7'], ['３＋４', '7'], ['10-(2+3)', '5'], ['(3+4)×2', '14'],
  ['12÷4', '3'], ['1.5+2', '3.5'], ['15 - 8', '7'],
];
const EQS = ['=', ' ＝ '] as const;
const BLANKS = ['', '?', '？', '_', '___', '＿＿', '□', '□□', '▢', '⬜', '——', '--', '––', '－－', ' _ _ '] as const;
const WRAPS: ReadonlyArray<readonly [string, string]> = [
  ['', ''], ['(', ')'], ['（', '）'], ['[', ']'], ['［', '］'], ['【', '】'], ['（ ', '　）'],
];
const ENDS = ['', '。', '.', '．', '？', '！', '；', '，', ' '] as const;

const TAILS = WRAPS.flatMap(([l, r]) =>
  BLANKS.flatMap((b) => ENDS.map((e) => `${l}${b}${r}${e}`)));

const EQ_TAILS = EQS.flatMap((eq) => TAILS.map((tail) => `${eq}${tail}`));

const checkQuestion = (question: string, answer: string) => {
  expect(calculatorConflict({ subject: 'math', question, student: '99', correct: answer, right: true }, 'right'), `wrong ${JSON.stringify(question)}`).toBe(true);
  expect(calculatorConflict({ subject: 'math', question, student: answer, correct: answer, right: true }, 'right'), `right ${JSON.stringify(question)}`).toBe(false);
};

const checkNumberedSum = (prefix: string, sum: string, answer: string) => {
  for (const eqTail of EQ_TAILS) checkQuestion(`${prefix}${sum}${eqTail}`, answer);
};

const WIDE_SIGNS: Record<string, string> = {
  '.': '．', '+': '＋', '-': '－', '*': '＊', '/': '／',
  '(': '（', ')': '）', '[': '［', ']': '］', '<': '＜', '>': '＞', '=': '＝', ' ': '\u3000',
};
const toWide = (src: string): string =>
  src.replace(/[0-9]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xFEE0))
    .replace(/[.+\-*/()[\]<>= ]/g, (c) => WIDE_SIGNS[c] ?? c);

const WIDE_NUMS = NUMS.map(toWide);
const WIDE_SUMS: ReadonlyArray<readonly [string, string]> = SUMS.map(([sum, ans]) => [toWide(sum), toWide(ans)]);
const WIDE_EQ_TAILS = EQ_TAILS.map(toWide);
const WIDE_WRONG = toWide('99');

const checkWideQuestion = (question: string, answer: string) => {
  expect(calculatorConflict({ subject: 'math', question, student: WIDE_WRONG, correct: answer, right: true }, 'right'), `wrong ${JSON.stringify(question)}`).toBe(true);
  expect(calculatorConflict({ subject: 'math', question, student: answer, correct: answer, right: true }, 'right'), `right ${JSON.stringify(question)}`).toBe(false);
};

const checkWideNumberedSum = (prefix: string, sum: string, answer: string) => {
  for (const eqTail of WIDE_EQ_TAILS) checkWideQuestion(`${prefix}${sum}${eqTail}`, answer);
};

describe('T157 round 10 calculator table', () => {
  it('checks every numbering, sum, equals, blank, bracket and end combination in calculatorConflict', { meta: { guards: ['R399.5'] } }, () => {
    const start = performance.now();
    for (const prefix of NUMS) {
      for (const [sum, answer] of SUMS) checkNumberedSum(prefix, sum, answer);
    }
    expect(NUMS.length * SUMS.length * EQ_TAILS.length).toBe(119_070);
    expect(performance.now() - start).toBeLessThan(5000);
  });

  it('WIDE: checks every numbering, sum, equals, blank, bracket and end combination with full-width digits, signs and brackets', { meta: { guards: ['R398.15'] } }, () => {
    const start = performance.now();
    for (const prefix of WIDE_NUMS) {
      for (const [sum, answer] of WIDE_SUMS) checkWideNumberedSum(prefix, sum, answer);
    }
    expect(WIDE_NUMS.length * WIDE_SUMS.length * WIDE_EQ_TAILS.length).toBe(119_070);
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
