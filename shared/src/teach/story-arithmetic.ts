// Check a spoken result against the other numbers of the same sentence.
import { asNumbers } from './math-claims';
import { checkPlaceValue, mentionsPlaceValue, placeValueSubject } from './place-value';
import { numberOccurrences } from './spoken-numbers';

const digits = (text: string): string => asNumbers(text).replace(/1共/g, '一共');
const action = /拿走|拿出|拿|飞走|游走|移走|去掉|减去|减|弯下|吃掉|吃了|送走|借走|用掉|用了|少了|摔坏|加上|再加|添|再来|给了|给|买了|又买|多了|得到|送来|swim|fly|\b(?:take|minus|away|add|plus|more|gets?|gives?)\b/i;
const actionQuantity = new RegExp(`(?:${action.source})\\s*的\\s*[是有]\\s*$`, action.flags);
const take = /拿走|拿出|拿|飞走|游走|移走|去掉|减去|减|弯下|吃掉|吃了|送走|借走|用掉|用了|少了|摔坏|swim|fly|\b(?:take|minus|away)\b/i;
const add = /加上|再加|加|添|再来|来了|(?<!原)来|补给|给|买了|又买|多了|得到|送来|\b(?:add|plus|more|gets?)\b/i;
const give = /从\s*(\d+).{0,8}(?:拿|取)出?\s*(\d+).{0,6}给\s*(\d+)|(?:take|give)\s+(\d+)\s+from\s+(\d+)\s+to\s+(?:make\s+)?(\d+)/i;
const beforeMark = /(?:还剩下(?!的)|剩下(?!的)|还剩(?!下)|(?<!还)剩(?!下)|还有|留下|现在有|(?<!没)有|一共|合起来|加起来|凑成|凑满|凑(?=\d)|变成|就是|得|是|into|\b(?:left|makes|leaves|is)\b)\s*$/i;
const afterMark = /^\s*(?:(?:个|只|块|颗|支|根)|[a-z]+)?\s*(?:is |are )?left\b/i;
const placeMark = /(?:十位|10位|个位|百位|左边|右边)\s*(?:也)?是\s*$/;
const denied = /(?:不是|不等于|并非|\bis not\b|\bare not\b|\bnot)\s*$/i;
const asked = /(?:几|多少|吗|what|how many)\s*$/i;
const clock = /^\s*(?:点|时|分|半)|^\s*o'?clock\b/i;
const statedRemainder = /剩下\s*的\s*[是有]\s*$/;
const outcome = /(?:还剩下(?!的)|剩下(?!的)|还剩(?!下)|(?<!还)剩(?!下)|还有|留下|现在有|变成|就是|得|凑成|凑满|合起来|加起来|\b(?:left|makes|leaves)\b)\s*$/i;
const addedRemaining = /(?:加|和)\s*(?:还)?剩下(?!的)\s*$/;

type Hit = { value: number; before: string; after: string; at: number };
type Clause = { text: string; start: number };

const hitsOf = (text: string): Hit[] =>
  numberOccurrences(digits(text)).flatMap((hit) => clock.test(hit.after) ? [] : [{ ...hit, at: hit.before.length }]);

export const namesStoryQuantity = (text: string): boolean =>
  hitsOf(text).some(({ before }) => actionQuantity.test(before) || statedRemainder.test(before));

const clausesOf = (text: string): Clause[] => {
  const line = digits(text);
  return line.split(/[,，;；]/).reduce<{ clauses: Clause[]; start: number }>((acc, part) => ({
    clauses: part.trim() ? [...acc.clauses, { text: part, start: acc.start }] : acc.clauses,
    start: acc.start + part.length + 1,
  }), { clauses: [], start: 0 }).clauses;
};

const placeSubjectOf = (text: string, given: readonly number[]): number | undefined =>
  placeValueSubject(digits(text)) ?? given.find((n) => n >= 10);

const placeClause = (clause: string, subject?: number): boolean | null => {
  const checked = checkPlaceValue(digits(clause), subject);
  if (checked !== null) return checked;
  return mentionsPlaceValue(clause) ? false : null;
};

const inClause = (hit: Hit, clause: Clause): boolean =>
  hit.at >= clause.start && hit.at < clause.start + clause.text.length + 1;

const resultsOf = (text: string): Hit[] =>
  hitsOf(text).filter((hit) =>
    (beforeMark.test(hit.before) || afterMark.test(hit.after))
    && !addedRemaining.test(hit.before)
    && !asked.test(hit.after) && !placeMark.test(hit.before) && !denied.test(hit.before));

const pairHits = (result: number, others: readonly number[], signs: readonly number[]): boolean =>
  others.some((a, i) => others.slice(i + 1).some((b) => signs.some((sign) => a + sign * b === result || b + sign * a === result)));

const directed = (text: string): readonly number[] => {
  const line = digits(text);
  const minus = take.test(line) || /给/.test(line), plus = add.test(line);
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

const actionBefore = (text: string, at: number): boolean => action.test(digits(text).slice(0, at));

const justified = (hit: Hit, text: string, given: readonly number[], operands: readonly Hit[], context: readonly number[]): boolean => {
  const others = operands.filter((other) => other.at !== hit.at).map(({ value }) => value);
  const pool = others.length >= 2 ? others : [...others, ...given, ...context];
  if (transfer(text).includes(hit.value) || fillsTen(text, hit.value, pool)) return true;
  if (pool.length >= 2 && pairHits(hit.value, pool, directed(text))) return true;
  if (actionBefore(text, hit.at) || outcome.test(hit.before) || statedRemainder.test(hit.before) || afterMark.test(hit.after)) return false;
  return given.includes(hit.value) || (given.length === 0 && others.length < 2);
};

export const storyArithmeticBad = (text: string, given: readonly number[] = []): boolean => {
  const subject = placeSubjectOf(text, given);
  const clauses = clausesOf(text);
  const places = clauses.map((clause) => ({ clause, place: placeClause(clause.text, subject) }));
  if (places.some(({ place }) => place === false)) return true;
  const placeClauses = places.filter(({ place }) => place === true).map(({ clause }) => clause);
  const hits = hitsOf(text);
  const operands = hits.filter((hit) => !placeClauses.some((clause) => inClause(hit, clause) && hit.value < 10));
  const context = placeClauses.flatMap((clause) => hits.filter((hit) => inClause(hit, clause) && hit.value >= 10).map(({ value }) => value));
  const marked = resultsOf(text).filter((hit) => !placeClauses.some((clause) => inClause(hit, clause)));
  const quantities = marked.filter((hit) => actionQuantity.test(hit.before));
  if (quantities.some((hit) => !given.includes(hit.value))) return true;
  const results = marked.filter((hit) => !actionQuantity.test(hit.before));
  if (!results.length) return false;
  if (operands.length + given.length + context.length < 2) return false;
  return results.some((hit) => !justified(hit, text, given, operands, context));
};
