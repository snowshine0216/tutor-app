import { evalExpr, truthOf } from '../verify';
import { asNumbers } from './math-claims';
import { EXPRESSION, normalizeMath } from './math-expression';
import { NUMBER_TOKEN, numberWord } from './numbers';

const split = new RegExp(`(${NUMBER_TOKEN})(?:个|只|块|颗|支|根|本|条)?(?:可以|能)?(?:分成|拆成)(${NUMBER_TOKEN})和(?:几|什么|多少)`);

export const splitAsked = (text: string): { total: number; given: number } | null => {
  const parts = text.normalize('NFKC').replace(/\s/g, '').match(split);
  if (!parts) return null;
  const total = numberWord(parts[1]!), given = numberWord(parts[2]!);
  return total === null || given === null ? null : { total, given };
};

const result = new RegExp(String.raw`(${EXPRESSION})\s*=\s*(?:几|多少|what\b|□|_{2,})`, 'i');
const missing = /(-?\d+)\s*([+\-])\s*(?:几|多少|what\b|□|_{2,})\s*=\s*(-?\d+)/i;

export const questionExpression = (text: string): string | null => {
  const parts = splitAsked(text);
  if (parts) return `${parts.total}-${parts.given}`;
  const math = normalizeMath(text);
  const fill = math.match(missing);
  if (fill) return fill[2] === '+' ? `${fill[3]}-${fill[1]}` : `${fill[1]}-${fill[3]}`;
  const expression = math.match(result)?.[1];
  return expression && /\d\s*[+*/-]/.test(expression) ? expression : null;
};

export const numericQuestion = (text: string): number | null => evalExpr(questionExpression(text));

export const checkExpressionValue = (expression: string) => {
  const cmp = asNumbers(expression).split(/○|[<>=□]/);
  if (cmp.length === 2) return truthOf({ kind: 'compare', left: cmp[0]!, right: cmp[1]! });
  return evalExpr(expression);
};
