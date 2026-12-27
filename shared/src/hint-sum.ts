import { sentences } from './hint-span';

const QTY_AT = /(?<!\d|\d\.|第\s*)\d+(?!\d|\.\d)|●+/g;
const value = (token: string) => token.startsWith('●') ? token.length : Number(token);
const related = (a: number, b: number, c: number) => a + b === c || a - b === c || b - a === c;
const triple = (a: number, b: number, c: number) => related(a, b, c) || related(a, c, b) || related(b, c, a);
const hit = (a: number, b: number, c: number, want: number) => [a, b, c].includes(want) && triple(a, b, c);

const triples = (nums: readonly number[]) =>
  nums.flatMap((n, i) => nums.slice(i + 1).flatMap((m, dj) => nums.slice(i + dj + 2).map((p) => [n, m, p] as const)));

const sentenceSum = (sentence: string, want: number) => {
  const nums = [...sentence.matchAll(QTY_AT)].map((match) => value(match[0]));
  return nums.includes(want) && nums.length >= 3 && triples(nums).some(([a, b, c]) => hit(a, b, c, want));
};

/** True when one sentence names the answer and two other mentions complete a + b = c or a − b = c. */
export const completedSum = (text: string, answer: string) =>
  sentences(text).some((sentence) => sentenceSum(sentence, Number(answer)));
