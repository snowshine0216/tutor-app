// A complete comparison of the worksheet sides is the final answer, even on an earlier step.
import { answerShapes } from './child-language';
import { comparedSides, comparisonClaimTrue, comparisonValues, comparisonWord } from './child-math';
import { completeEquation } from './math-expression';
import type { TeachItem, TeachStep } from './types';

const asksCompare = (step: TeachStep): boolean => /○|哪个[大小多少]/.test(`${step.question}${step.questionZh ?? ''}`);

// “8+3=11” works out one side, even when the other side is 11 too.
const oneSum = (text: string): boolean => {
  const sides = completeEquation(text)?.expr.split('=') ?? [];
  return sides.length === 2 && sides.filter((side) => /\d\s*[+*/-]/.test(side)).length === 1;
};

const worksheetComparison = (text: string, item: TeachItem): boolean | null => {
  const pair = comparisonValues(item.question);
  if (!pair || oneSum(text)) return null;
  const sides = comparedSides(text);
  if (sides && !(sides.includes(pair[0]) && sides.includes(pair[1]))) return null; // 8+3=11 is a step, not a claim about 11 ○ 17
  const said = comparisonClaimTrue(text.replace(/吗$/, '').replace(/\bis\b/gi, ' '), pair[0], pair[1]);
  if (said !== null) return said;
  const sign = comparisonWord(text.replace(/吗$/, ''));
  if (!sign) return null;
  return sign === '>' ? pair[0] > pair[1] : sign === '<' ? pair[0] < pair[1] : pair[0] === pair[1];
};

export const earlyComparisonReply = (text: string, step: TeachStep, item: TeachItem) => {
  if (asksCompare(step) || item.check?.kind !== 'compare') return null;
  const said = [text, ...answerShapes(text)].map((form) => worksheetComparison(form, item)).find((v) => v !== null);
  if (said === true) return { kind: 'answer' as const, match: 'early_final' as const, value: item.correctAnswer };
  if (said === false) return { kind: 'unclear' as const, text };
  return null;
};
