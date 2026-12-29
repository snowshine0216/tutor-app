// Check explicit symbolic exercises against the answer the child will enter. Word-problem meaning stays with the model.
import { toAscii } from './width';

type Evaluate = (expression: string) => number | null;
const BLANK = /□|_+|\?+/g;
const ATOM = String.raw`(?:\d+(?:\.\d+)?|□|_+|\?+|\([\d\s()+\-*×÷/−□_?]+\))`;
const EXPRESSION = String.raw`[-−]?${ATOM}(?:\s*[+\-*×÷/−xX]\s*[-−]?${ATOM})*`;
const MATH = new RegExp(String.raw`${EXPRESSION}\s*[=○]\s*(?:${EXPRESSION})?`, 'g');
const normalize = (text: string) => toAscii(text.normalize('NFKC')).replace(/\(\s*\)/g, '□');

const equationAgrees = (left: string, right: string, answer: string, evaluate: Evaluate): boolean => {
  const replace = (s: string) => s.replace(BLANK, answer);
  const l = evaluate(replace(left));
  const r = evaluate(replace(right.trim() || '□'));
  // A prose fragment containing '=' may not be an equation. Only an explicit exercise is checked here.
  if (l === null || r === null) return true;
  return l === r;
};

const comparisonAgrees = (left: string, right: string, answer: string, evaluate: Evaluate): boolean => {
  const l = evaluate(left), r = evaluate(right);
  if (l === null || r === null) return true;
  return answer === (l > r ? '>' : l < r ? '<' : '=');
};

export const displayedAnswerAgrees = (question: string, answer: string, evaluate: Evaluate): boolean =>
  [...normalize(question).matchAll(MATH)].every(([exercise]) => {
    const [left = '', right = ''] = exercise.split(/[=○]/);
    return exercise.includes('○') ? comparisonAgrees(left, right, answer, evaluate)
      : equationAgrees(left, right, answer, evaluate);
  });
