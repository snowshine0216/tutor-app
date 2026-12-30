import { evalExpr } from '../verify';
import { NUMBER_TOKEN, numberWord } from './numbers';

const units = /(?<=\d)\s*(?:个|只|块|颗|支|根|本|条|张)(?=\s*(?:[+*/=-]|$))/g;

const joined = new RegExp(`(${NUMBER_TOKEN})\\s*([个只块颗支根本条])?\\s*(?:和|与|跟|加)\\s*(${NUMBER_TOKEN})\\s*(?:[个只块颗支根本条])?\\s*(?:合起来|加起来|放(?:在)?一起)\\s*(?:一共)?`, 'gi');

const operators = (text: string) => text.normalize('NFKC').toLowerCase()
  .replace(joined, '$1+$3')
  .replace(/从\s*(?=(\d|[十百一二三四五六七八九])\s*(?:个|只)?\s*(?:里|里面)\s*拿走)/g, '')
  .replace(/(\d|[十百一二三四五六七八九])\s*(?:个|只)?\s*(?:里|里面)\s*(?=拿走)/g, '$1')
  .replace(/[−－]/g, '-').replace(/×|(?<=\d)\s*x\s*(?=\d)/g, '*').replace(/÷/g, '/')
  .replace(/\b(?:minus|take away)\b|减去?|拿走/g, '-')
  .replace(/\bplus\b|再?加上?|再添/g, '+')
  .replace(/\btimes\b|乘以?/g, '*').replace(/\bdivided by\b|除以?/g, '/')
  .replace(/等于|\bequals?\b/g, '=')
  .replace(/(?:，|,)\s*(?==|还剩|剩|就是|一共|得)/g, '');

export const normalizeMath = (text: string, spokenResult = true): string => {
  const math = operators(text);
  const result = spokenResult ? math.replace(/还?剩下?|就是|一共是?|得到|得出|得|(?<!不)是|\bis\b/g, '=') : math;
  return result.replace(new RegExp(NUMBER_TOKEN.replace('-?\\d+', '\\d+'), 'gi'), (token) =>
    String(numberWord(token) ?? token)).replace(units, '');
};

export const EXPRESSION = String.raw`(?:-?[\d(][\d.()+*/\s-]*[\d)]|-?\d)`;
const equality = new RegExp(String.raw`^${EXPRESSION}(?:\s*=\s*${EXPRESSION})+$`);

type SpokenEquation = { expr: string; rhs: number; isTrue: boolean };

export const readEquality = (expr: string): SpokenEquation | null => {
  const sides = expr.split('=').map((side) => /\d\s+\d/.test(side) ? null : evalExpr(side));
  const rhs = sides.at(-1);
  if (sides.length < 2 || rhs === null || rhs === undefined || sides.includes(null)) return null;
  return { expr: expr.trim(), rhs, isTrue: sides.every((value) => value === rhs) };
};

export const completeEquation = (text: string): SpokenEquation | null => {
  const start = text.trim().replace(new RegExp(`^从\\s*(?=${NUMBER_TOKEN}\\s*(?:个|只)?\\s*(?:里|里面)\\s*拿走)`, 'i'), '');
  if (!new RegExp(`^(?:\\(|${NUMBER_TOKEN})`, 'i').test(start)) return null;
  const expr = normalizeMath(start).trim();
  return equality.test(expr) ? readEquality(expr) : null;
};

const addition = /^(\d+)\s*\+\s*(\d+)$/;
const subtraction = /^(\d+)\s*-\s*(\d+)$/;

export const isInverseAddition = (equation: SpokenEquation, stepExpr: string, expected: number): boolean => {
  const step = normalizeMath(stepExpr).trim().match(subtraction);
  if (!step) return false;
  return equation.expr.split('=').some((side) => {
    const operands = side.trim().match(addition);
    if (!operands || equation.rhs !== Number(step[1])) return false;
    const numbers = operands.slice(1).map(Number);
    return numbers.includes(expected) && numbers.includes(Number(step[2]));
  });
};
