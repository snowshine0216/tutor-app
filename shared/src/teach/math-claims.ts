import { evalExpr } from '../verify';
import { EXPRESSION, normalizeMath, readEquality } from './math-expression';
import { NUMBER_TOKEN, numberWord } from './numbers';

const quantity = String.raw`(-?\d+(?:\.\d+)?)\s*(?:个|只|块|颗|支|根|本|条|张|枚)?\s*`;
const questionTail = /^(?:吗|么|没有|不?对吗|还是|或者|or\b)/i;
const relationship = /[><≠≥≤]|大于|小于|不少于|不大于|不少|不多|一样多|等多|greater than|less than/i;

export const asNumbers = (text: string): string =>
  text.normalize('NFKC').toLowerCase().replace(new RegExp(NUMBER_TOKEN.replace('-?\\d+', '\\d+'), 'gi'), (raw) =>
    String(numberWord(raw) ?? raw));

const relationTrue = (a: number, op: string, b: number): boolean => {
  if (/^(?:>|大于|大|多|greater than)$/.test(op)) return a > b;
  if (/^(?:<|小于|小|少|不够|less than)$/.test(op)) return a < b;
  if (/^(?:≥|够|不少于|不少)$/.test(op)) return a >= b;
  if (/^(?:≤|不大于|不多)$/.test(op)) return a <= b;
  if (op === '≠') return a !== b;
  return a === b;
};

const equalityPattern = String.raw`${EXPRESSION}(?:\s*=\s*${EXPRESSION})+`;
const equationsIn = (text: string) =>
  [...text.matchAll(new RegExp(equalityPattern, 'g'))].flatMap(([match]) => {
    const equation = match ? readEquality(match) : null;
    return equation ? [equation] : [];
  });

export const spokenEquations = (text: string) => [
  ...equationsIn(normalizeMath(text, false)),
  ...equationsIn(normalizeMath(text)).filter((eq) => /[+*/]|\d\s*-/.test(eq.expr)),
];

const symbolicFalse = (text: string): boolean => {
  const pattern = String.raw`${EXPRESSION}\s*([><≠≥≤])\s*${EXPRESSION}`;
  return [...normalizeMath(text).matchAll(new RegExp(pattern, 'g'))].some(([claim, symbol]) => {
    const [a, b] = claim!.split(symbol!).map(evalExpr);
    return a != null && b != null && !relationTrue(a, symbol!, b);
  });
};

const truthIn = (text: string, pattern: string, truth: (match: RegExpMatchArray) => boolean): boolean =>
  [...text.matchAll(new RegExp(pattern, 'gi'))].some((m) => {
    const rest = text.slice((m.index ?? 0) + m[0].length).trimStart();
    return !questionTail.test(rest) && !truth(m);
  });

const comparisonClaimsFalse = (text: string): boolean => {
  const compare = `${quantity}比\\s*${quantity}([大小多少])(?:\\s*${quantity})?`;
  const direct = `${quantity}(${relationship.source})\\s*${quantity}`;
  const enough = `${quantity}((?:不)?够)\\s*(?:减(?:去)?|拿走)\\s*${quantity}`;
  return truthIn(text, compare, ([, a, b, op, gap]) => relationTrue(Number(a), op!, Number(b)) &&
    (gap === undefined || Math.abs(Number(a) - Number(b)) === Number(gap))) ||
    truthIn(text, enough, ([, a, op, b]) => relationTrue(Number(a), op!, Number(b))) ||
    truthIn(text, direct, ([, a, op, b]) => relationTrue(Number(a), op!, Number(b)));
};

const splitClaimsFalse = (text: string): boolean => {
  const split = `${quantity}(?:可以|能)?(?:分成|拆成)\\s*${quantity}(?:和|与|、)\\s*${quantity}`;
  return truthIn(text, split, ([, total, first, second]) => Number(total) === Number(first) + Number(second));
};

export const hasFalseEquation = (text: string): boolean => {
  const numbers = asNumbers(text);
  return spokenEquations(text).some((eq) => !eq.isTrue) || symbolicFalse(text) || splitClaimsFalse(numbers) || comparisonClaimsFalse(numbers);
};

const stepComparison = (q: string): string | null => {
  const enough = q.match(new RegExp(`${quantity}(?:够不够|够)减\\s*${quantity}`));
  if (enough) return evalExpr(`${enough[1]}-${enough[2]}`)! >= 0 ? '够' : '不够';
  const size = q.match(new RegExp(`${quantity}比\\s*${quantity}([大小多少])还是([大小多少])`));
  if (!size) return null;
  return [size[3]!, size[4]!].find((op) => relationTrue(Number(size[1]), op, Number(size[2]))) ?? '一样多';
};

const askedSize = (question: string): string | null => {
  const which = question.match(new RegExp(`${quantity}(?:和|与)\\s*${quantity}(?:比一?比[，, ]*)?(?:中)?哪(?:个|边)([大小多少])`));
  if (!which) return null;
  const [, first, second, op] = which;
  const a = Number(first), b = Number(second);
  return a === b ? '一样多' : relationTrue(a, op!, b) ? String(a) : String(b);
};

export const questionComparison = (text: string): string | null => stepComparison(asNumbers(text)) ?? askedSize(asNumbers(text));

export const comparisonAnnounced = (text: string, sign: string, left: number, right: number): boolean => {
  const [a, b] = [String(left), String(right)].map((n) => n.replace('.', '\\.'));
  const value = asNumbers(text);
  const op = ({ '>': '>|大于|greater than', '<': '<|小于|less than', '=': '=|等于|equals?' } as Record<string, string>)[sign];
  const words = sign === '>' ? '[大多]' : sign === '<' ? '[小少]' : '一样多';
  if (!op) return false;
  return new RegExp(`(?<![\\d.])${a}\\s*(?:${op})\\s*${b}(?![\\d.])`).test(value) ||
    new RegExp(`(?<![\\d.])${a}\\s*比\\s*${b}\\s*${words}(?!\\s*(?:还是|或者))`).test(value);
};
