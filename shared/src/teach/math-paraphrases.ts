import { evalExpr } from '../verify';
import { asNumbers, spokenEquations } from './math-claims';
import { normalizeMath } from './math-expression';

const lookAtCalculation = /^(?:你看|先看|先算|算式是)?\s*[-\d.+*/()\s]+$/;
const instruction = /^(?:先|再)?(?:看|算|想|试|读)\s*\d+$/;

export const namesCalculation = (text: string): boolean => {
  const expression = normalizeMath(text).trim();
  if (instruction.test(expression)) return true;
  return lookAtCalculation.test(expression) && evalExpr(expression.replace(/^(?:你看|先看|先算)/, '')) !== null;
};

export const regroupingClaim = (text: string): boolean | null => {
  const line = asNumbers(text).replace(/[?？.。!！]+$/, '').replace(/,?\s*right\??$/, '').replace(/[,\s]+$/, '');
  const english = line.match(/^\s*(\d+)\s+has\s+(\d+)\s+(?:tens?|10)\s+and\s+(\d+)\s+ones?\s*$/i);
  if (english) return Math.floor(Number(english[1]) / 10) === Number(english[2]) && Number(english[1]) % 10 === Number(english[3]);
  const match = line.match(/^\s*(?:因为\s*)?(\d+)\s*(?:里)?(?:是|有)\s*(\d+)\s*个\s*10(?:[,，和]\s*(\d+)\s*个\s*1)?$/);
  if (!match) return null;
  const [, total, tens, remainder] = match;
  return Math.floor(Number(total) / 10) === Number(tens) && (remainder === undefined || Number(total) % 10 === Number(remainder));
};

export const shortNumberClaim = (text: string): boolean | null => {
  const math = asNumbers(text);
  const direction = math.match(/(\d+)\s*([大小])[,，]\s*(\d+)\s*([大小])/);
  if (direction && direction[2] !== direction[4]) {
    return (Number(direction[1]) > Number(direction[3])) === (direction[2] === '大') && direction[1] !== direction[3];
  }
  const next = math.match(/(\d+)\s*的?\s*(前|后)面?\s*是\s*(\d+)/);
  if (next) return Number(next[1]) + (next[2] === '后' ? 1 : -1) === Number(next[3]);
  const half = math.match(/(\d+)\s*的?\s*(?:一|1)半\s*是\s*(\d+)/);
  if (half) return Number(half[1]) / 2 === Number(half[2]);
  return null;
};

export const impliedComparison = (text: string): boolean | null => {
  const normalized = asNumbers(text);
  const tail = normalized.match(/[,，]\s*比\s*(\d+)\s*([大小多少])(?:[,，]|$)/);
  const result = tail && spokenEquations(normalized.slice(0, tail.index)).at(-1);
  if (result && tail) return result.isTrue && (/[大多]/.test(tail[2]!) ? result.rhs > Number(tail[1]) : result.rhs < Number(tail[1]));
  const ones = normalized.match(/(\d+)\s*[-−减]\s*(\d+)[,，]\s*个位\s*(\d+)\s*(不?够)减/);
  if (!ones) return null;
  const [, start, subtract, units, enough] = ones;
  return Number(start) % 10 === Number(units) && (Number(units) >= Number(subtract)) === (enough === '够');
};
