// When a question's words name plus or minus, the asked value is that operation on its two numbers.
import { asNumbers } from './math-claims';
import { askedOf } from './question-asks';
import { spokenNumbers } from './spoken-numbers';

const methodTen = /凑十法|破十法|make-ten|make ten/gi;
const numbersOf = (question: string): number[] => spokenNumbers(question.replace(methodTen, ' '));

// “比 8 多 2 是几” starts from 8.
const comparedTo = (question: string): number | null => {
  const m = asNumbers(question).match(/比\s*(\d+)\s*(多|少)\s*(\d+)/);
  return m ? Number(m[1]) + (m[2] === '多' ? 1 : -1) * Number(m[3]) : null;
};

const valueFrom = (question: string, nums: readonly number[]): number | null => {
  const [a, b] = nums;
  if (nums.length !== 2 || a === undefined || b === undefined) return null;
  const asked = askedOf(question.replace(methodTen, ' '));
  if (asked !== 'difference' && comparedTo(question) !== null) return comparedTo(question);
  if (asked === null) return null;
  return asked === 'sum' ? a + b : Math.abs(a - b);
};

export const wordOperationFits = (question: string, expected: number | string, operands: readonly number[] = []): boolean => {
  if (typeof expected !== 'number') return true;
  const nums = numbersOf(question);
  const asked = valueFrom(question, nums) ?? (nums.length < 2 ? valueFrom(question, operands) : null);
  if (asked === null || asked === expected) return true;
  return /凑成|凑满|\bmake\b/i.test(question) && nums.includes(expected);
};
