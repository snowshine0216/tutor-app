// When a question's words name plus or minus, the asked value is that operation on its two numbers.
import { givenAwaySign } from './giving';
import { asNumbers } from './math-claims';
import { spokenNumbers } from './spoken-numbers';

const methodTen = /凑十法|破十法|make-ten|make ten/gi;
const differenceAsk = /再加几|还差几|要数几个|差几|[多少]\s*(?:几|多少)|how many more|how many steps|离\s*\d+\s*差|数到\s*\d+[^？?]*要数/i;
const minusWord = /拿掉|去掉|拿走|吃掉|减去|减掉|飞走|游走|\b(?:take away|minus|left|gives? away|gave away)\b|还剩|剩下(?!的)/i;
const plusWord = /加上|再加|再添|一共|合起来|加起来|\b(?:plus|in all|more than)\b/i;
const countBack = /往回数|counting back|count back/i;
const countOn = /往后数|再数|count(?:ing)? (?:on|more)\b/i;
const missingPart = /(?:再加|加|再添上?|拆出|分成.{0,4}和)\s*几|how many more|how many steps/i;

const numbersOf = (question: string): number[] =>
  spokenNumbers(question.replace(methodTen, ' '));

const startNumber = (question: string): number | null => {
  const hit = question.match(/从\s*(\d+)|from\s+(\d+)/i);
  const raw = hit?.[1] ?? hit?.[2];
  return raw === undefined ? null : Number(raw);
};

const orderedPair = (question: string, nums: readonly number[]): readonly [number, number] | null => {
  if (nums.length !== 2) return null;
  const [first, second] = nums;
  if (first === undefined || second === undefined) return null;
  const start = startNumber(question);
  if (start !== null && nums.includes(start)) return [start, first === start ? second : first];
  return first >= second ? [first, second] : [second, first];
};

const namedSign = (question: string): 1 | -1 | null => {
  const minus = minusWord.test(question) || countBack.test(question);
  const plus = plusWord.test(question) || countOn.test(question);
  if (minus && !plus) return -1;
  if (plus && !minus) return 1;
  return minus ? null : givenAwaySign(asNumbers(question));
};

// “比 8 多 2 是几” starts from 8.
const comparedTo = (question: string): number | null => {
  const m = question.match(/比\s*(\d+)\s*(多|少)\s*(\d+)/);
  return m ? Number(m[1]) + (m[2] === '多' ? 1 : -1) * Number(m[3]) : null;
};

const valueFrom = (question: string, nums: readonly number[]): number | null => {
  const pair = orderedPair(question, nums);
  if (!pair) return null;
  if (differenceAsk.test(question) || missingPart.test(question)) return Math.abs(pair[0] - pair[1]);
  if (/比\s*\d+\s*(?:多|少)\s*\d+/.test(asNumbers(question))) return comparedTo(asNumbers(question));
  const sign = namedSign(question);
  return sign === null ? null : pair[0] + sign * pair[1];
};

const wordOperationValue = (question: string): number | null => valueFrom(question, numbersOf(question));

export const wordOperationFits = (question: string, expected: number | string, operands: readonly number[] = []): boolean => {
  if (typeof expected !== 'number') return true;
  const asked = wordOperationValue(question) ?? (numbersOf(question).length < 2 ? valueFrom(question, operands) : null);
  if (asked === null || asked === expected) return true;
  return /凑成|凑满|\bmake\b/i.test(question) && numbersOf(question).includes(expected);
};
