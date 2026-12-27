// Check a spoken result against the other numbers of the same sentence.
import { asNumbers } from './math-claims';
import { checkPlaceValue } from './place-value';
import { numberOccurrences } from './spoken-numbers';

const digits = (text: string): string => asNumbers(text).replace(/1共/g, '一共');
const action = /拿走|拿出|拿|飞走|游走|移走|去掉|减去|减|弯下|加上|再加|添|再来|给了|给|swim|fly|\b(?:take|minus|away|add|plus|more|gets?|gives?)\b/i;
const take = /拿走|拿出|拿|飞走|游走|移走|去掉|减去|减|弯下|swim|fly|\b(?:take|minus|away)\b/i;
const add = /加上|再加|加|添|再来|来了|来|补给|给|\b(?:add|plus|more|gets?)\b/i;
const give = /从\s*(\d+).{0,8}(?:拿|取)出?\s*(\d+).{0,6}给\s*(\d+)|(?:take|give)\s+(\d+)\s+from\s+(\d+)\s+to\s+(?:make\s+)?(\d+)/i;
const beforeMark = /(?:还剩(?!下)|(?<!还)剩(?!下)|还有|留下|现在有|(?<!没)有|一共|合起来|加起来|凑成|凑满|凑(?=\d)|变成|就是|得|是|into|\b(?:left|makes|leaves|is|are)\b)\s*$/i;
const afterMark = /^\s*(?:个|只|块|颗|支|根)?\s*(?:is |are )?left\b/i;
const placeMark = /(?:十位|10位|个位|百位|左边|右边)\s*(?:也)?是\s*$/;
const denied = /(?:不是|不等于|并非|\bis not\b|\bare not\b|\bnot)\s*$/i;
const asked = /(?:几|多少|吗|what|how many)\s*$/i;
const clock = /^\s*(?:点|时|分|半)|^\s*o'?clock\b/i;

type Hit = { value: number; before: string; after: string; at: number };

const hitsOf = (text: string): Hit[] =>
  numberOccurrences(digits(text)).flatMap((hit) => clock.test(hit.after) ? [] : [{ ...hit, at: hit.before.length }]);

const actionAt = (text: string): number => digits(text).search(action);

const resultsOf = (text: string): Hit[] => {
  const start = actionAt(text);
  return hitsOf(text).filter((hit) =>
    hit.at >= start && (beforeMark.test(hit.before) || afterMark.test(hit.after))
    && !asked.test(hit.after) && !placeMark.test(hit.before) && !denied.test(hit.before));
};

const pairHits = (result: number, others: readonly number[], signs: readonly number[]): boolean =>
  others.some((a, i) => others.slice(i + 1).some((b) => signs.some((sign) => a + sign * b === result || b + sign * a === result)));

const directed = (text: string): readonly number[] => {
  const line = digits(text);
  const minus = take.test(line), plus = add.test(line);
  if (minus && !plus) return [-1];
  if (plus && !minus) return [1];
  return [1, -1];
};

const transfer = (text: string): readonly number[] => {
  const match = digits(text).match(give);
  if (!match) return [];
  const [from, taken, to] = match[1] ? [match[1], match[2], match[3]] : [match[5], match[4], match[6]];
  return [Number(from) - Number(taken), Number(to) + Number(taken)];
};

const fillsTen = (text: string, result: number, others: readonly number[]): boolean =>
  /凑满|凑成|凑\s*10|make .+ into 10|into ten/i.test(text) && result === 10
    && (pairHits(10, others, [1]) || others.includes(10) || transfer(text).includes(10));

const justified = (hit: Hit, text: string, given: readonly number[]): boolean => {
  const sentence = hitsOf(text).filter((other) => other.at !== hit.at).map(({ value }) => value);
  if (!sentence.length && given.includes(hit.value)) return true;
  const others = sentence.length >= 2 ? sentence : [...sentence, ...given];
  if (/一共/.test(hit.before) && others.length < 2) return true;
  if (transfer(text).includes(hit.value) || fillsTen(text, hit.value, others)) return true;
  return others.length > 0 && pairHits(hit.value, others, directed(text));
};

export const storyArithmeticBad = (text: string, given: readonly number[] = []): boolean => {
  if (checkPlaceValue(digits(text)) !== null) return false;
  const values = hitsOf(text);
  if (values.length + given.length < 2) return false;
  const results = resultsOf(text);
  if (!results.length) return false;
  return results.some((hit) => !justified(hit, text, given));
};
