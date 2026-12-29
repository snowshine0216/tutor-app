// A complete comparison of the worksheet sides is the final answer, even on an earlier step.
import { comparisonClaimTrue, comparisonValues, comparisonWord } from './child-math';
import type { TeachItem, TeachStep } from './types';

const asksCompare = (step: TeachStep): boolean => /○|哪个[大小多少]/.test(`${step.question}${step.questionZh ?? ''}`);

const worksheetComparison = (text: string, item: TeachItem): boolean | null => {
  const pair = comparisonValues(item.question);
  if (!pair) return null;
  const said = comparisonClaimTrue(text.replace(/吗$/, '').replace(/\bis\b/gi, ' '), pair[0], pair[1]);
  if (said !== null) return said;
  const sign = comparisonWord(text.replace(/吗$/, ''));
  if (!sign) return null;
  return sign === '>' ? pair[0] > pair[1] : sign === '<' ? pair[0] < pair[1] : pair[0] === pair[1];
};

export const earlyComparisonReply = (text: string, step: TeachStep, item: TeachItem) => {
  if (asksCompare(step) || item.check?.kind !== 'compare') return null;
  const said = worksheetComparison(text, item);
  if (said === true) return { kind: 'answer' as const, match: 'early_final' as const, value: item.correctAnswer };
  if (said === false) return { kind: 'unclear' as const, text };
  return null;
};
