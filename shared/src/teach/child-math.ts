import { evalExpr, plausible, truthOf } from '../verify';
import { completeEquation, EXPRESSION, isInverseAddition, normalizeMath } from './math-expression';
import { NUMBER_TOKEN, numberReply, numberWord } from './numbers';
import { splitAsked } from './question-math';
import { spokenNumbers } from './spoken-numbers';
import type { TeachItem, TeachStep } from './types';

const splitReply = new RegExp(`^(?:(${NUMBER_TOKEN})?(?:可以|能)?(?:分成|拆成))?(${NUMBER_TOKEN})(?:\\s*和\\s*| and )(${NUMBER_TOKEN})$`);

const splitParts = (text: string) => {
  const m = text.match(splitReply);
  if (!m) return null;
  const [total, first, second] = m.slice(1).map((v) => numberWord(v ?? ''));
  return { total, first, second };
};

export const correctSplit = (text: string, step: TeachStep, expected: number): boolean => {
  const question = splitAsked(step.questionZh ?? step.question);
  const parts = splitParts(text);
  if (!question || !parts) return false;
  const { total, given } = question;
  return given === parts.first && expected === parts.second &&
    total === given + expected && (parts.total === null || parts.total === total);
};

export const comparisonWord = (text: string) => {
  if (/^(?:>|大于(?:号)?|greater than(?: sign)?)$/i.test(text)) return '>';
  if (/^(?:<|小于(?:号)?|less than(?: sign)?)$/i.test(text)) return '<';
  if (/^(?:=|等于(?:号)?|等号|equal(?:s| to)?(?: sign)?)$/i.test(text)) return '=';
  return null;
};

const finalValue = (item: TeachItem) => truthOf(item.check) ?? (
  item.kind === 'math_zh' || item.kind === 'math_en'
    ? numberReply(item.correctAnswer) ?? comparisonWord(item.correctAnswer) : null
);

const answer = (match: 'step' | 'wrong' | 'early_final', value: number | string) =>
  ({ kind: 'answer' as const, match, value: String(value) });

export const earlyMathAnswer = (text: string, item: TeachItem) => {
  const eq = completeEquation(text);
  const value = eq ? (eq.isTrue ? eq.rhs : null) : numberReply(text.replace(/吗$/, ''), item.question) ?? comparisonWord(text);
  return value !== null && value === finalValue(item) ? answer('early_final', value) : null;
};

const equationAnswer = (text: string, step: TeachStep, item: TeachItem, expected: number) => {
  const eq = completeEquation(text);
  if (!eq || step.check.kind !== 'calc') return null;
  if (!eq.isTrue) return answer('wrong', eq.expr);
  if (eq.rhs === expected || isInverseAddition(eq, step.check.expr, expected)) return answer('step', expected);
  return earlyMathAnswer(text, item);
};

export const asksCompare = (step: TeachStep): boolean =>
  /○|哪(?:一)?个(?:数字?)?(?:比较|更)?[大小多少]/.test(`${step.question}${step.questionZh ?? ''}`);

const numbersIn = (text: string): readonly number[] => spokenNumbers(text.replace(/哪一个/g, '哪个'));

// The two numbers the question names, or the worksheet's when it names none. A third number makes the pair unclear.
const comparedPair = (question: string, worksheet: string): readonly [number, number] | null => {
  const asked = numbersIn(question), found = asked.length ? asked : numbersIn(worksheet);
  return found.length === 2 ? [found[0]!, found[1]!] : null;
};

// “7 比较大”, “7更大” and “7这个数大” all say 7大.
const plainSize = (text: string): string =>
  text.replace(new RegExp(`^(${NUMBER_TOKEN})\\s*(?:这个|那个)?(?:数字?)?`), '$1').replace(/\s*(?:比较|更)\s*(?=[大小]$)/, '');

const printedComparison = new RegExp(`(${EXPRESSION})\\s*○\\s*(${EXPRESSION})`);

export const comparisonValues = (question: string): readonly [number, number] | null => {
  const match = normalizeMath(question, false).match(printedComparison);
  const left = evalExpr(match?.[1]), right = evalExpr(match?.[2]);
  return left !== null && right !== null ? [left, right] : null;
};

const namedComparison = (text: string) =>
  normalizeMath(text, false).match(/^(.+?)\s*(大于|小于|等于|[<>=]|比|greater than|less than)\s*(.+?)([大小])?$/);

/** The two values a reply such as “11小于17” compares. */
export const comparedSides = (text: string): readonly number[] | null => {
  const named = namedComparison(text.replace(/\bis\b/gi, ' '));
  const values = named ? [evalExpr(named[1]), evalExpr(named[3])] : [];
  return values.length && values.every((v) => v !== null) ? values as number[] : null;
};

const sideClaimTrue = (value: number | null, size: string, left: number, right: number): boolean | null => {
  if (value !== left && value !== right) return null;
  if (left === right) return false; // neither side is bigger or smaller
  return value === (size === '大' ? Math.max(left, right) : Math.min(left, right));
};

export const comparisonClaimTrue = (text: string, left: number, right: number): boolean | null => {
  const bare = text.replace(/\s+/g, '');
  const sign = comparisonWord(bare);
  if (sign) return sign === '>' ? left > right : sign === '<' ? left < right : left === right;
  const side = bare.match(new RegExp(`^(${NUMBER_TOKEN})([大小])$`));
  if (side) return sideClaimTrue(numberWord(side[1]!), side[2]!, left, right);
  const named = namedComparison(text);
  if (!named) return null;
  const a = evalExpr(named[1]), b = evalExpr(named[3]);
  if (a === null || b === null) return null;
  if (!((a === left && b === right) || (a === right && b === left))) return false;
  if (named[2] === '比') return named[4] === '小' ? a < b : named[4] === '大' ? a > b : null;
  if (named[2] === '=' || named[2] === '等于') return a === b;
  return /小于|<|less than/.test(named[2]!) ? a < b : a > b;
};

export const comparisonReply = (text: string, step: TeachStep, item: TeachItem) => {
  if (!asksCompare(step)) return null;
  const question = step.questionZh ?? step.question;
  const pair = comparisonValues(question) ?? (question.includes('○') ? comparisonValues(item.question) : null) ??
    comparedPair(question, item.question);
  const said = pair ? comparisonClaimTrue(plainSize(text.replace(/吗$/, '')), pair[0], pair[1]) : null;
  if (said === null || !pair) return null;
  const sign = pair[0] > pair[1] ? '>' : pair[0] < pair[1] ? '<' : '=';
  const winner = String(pair[0] >= pair[1] ? pair[0] : pair[1]);
  const value = step.check.kind === 'calc' && typeof step.check.expected === 'string' ? sign : winner;
  return answer(said ? 'step' : 'wrong', said ? value : text);
};

export const calcAnswer = (text: string, step: TeachStep, item: TeachItem) => {
  if (step.check.kind !== 'calc') return null;
  const { expected } = step.check;
  const candidate = text.replace(/吗$/, '');
  const compared = comparisonReply(candidate, step, item);
  if (compared) return compared;
  if (typeof expected === 'string') {
    const sign = comparisonWord(candidate);
    return sign === expected ? answer('step', sign) : earlyMathAnswer(candidate, item) ?? (sign ? answer('wrong', sign) : null);
  }
  if (correctSplit(candidate, step, expected)) return answer('step', expected);
  const value = numberReply(candidate, item.question);
  if (value === null) return equationAnswer(candidate, step, item, expected);
  if (!plausible(value)) return null;
  if (value === expected) return answer('step', value);
  return earlyMathAnswer(candidate, item) ?? answer('wrong', value);
};
