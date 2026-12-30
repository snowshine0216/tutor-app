// Fixes in a written plan that need no new model call: text she never hears, and a demonstration code can state itself.
import { hasChinese } from '../practice-diversity';
import { matchesKey } from './plan-check';
import { goalProblems, togetherLineProblems } from './plan-lines';
import type { StepCheck, TeachItem, TeachPlan, TeachStep } from './types';

const heardWording = (step: TeachStep, item: TeachItem): TeachStep => {
  if (item.kind === 'english') return step;
  const { questionZh, hintZh, togetherZh, clueZh, ...spoken } = step;
  return { ...spoken, question: questionZh ?? step.question, hint: hintZh ?? step.hint, together: togetherZh ?? step.together,
    ...(clueZh ?? step.clue ? { clue: clueZh ?? step.clue } : {}) };
};

const resultLine = (check: StepCheck, inChinese: boolean): string => {
  if (check.kind === 'calc' && typeof check.expected === 'number') return `${check.expr.replace(/\s*([-+*/])\s*/g, ' $1 ')} = ${check.expected}${inChinese ? '。' : '.'}`;
  const answers = check.kind === 'calc' ? [String(check.expected)] : check.accepted;
  const answer = answers.find((text) => hasChinese(text) === inChinese) ?? answers[0] ?? '';
  return inChinese ? `可以说“${answer}”。` : `We can say “${answer}”.`;
};

const repairTogether = (step: TeachStep, item: TeachItem, last: boolean): TeachStep => {
  const usable = (text: string) => !togetherLineProblems(text, step, item, last).length;
  const repaired = (text: string, inChinese: boolean) => {
    const own = resultLine(step.check, inChinese);
    return !usable(text) && usable(own) ? own : text;
  };
  return { ...step, together: repaired(step.together, item.kind !== 'english'),
    ...(step.togetherZh ? { togetherZh: repaired(step.togetherZh, true) } : {}) };
};

const repairGoal = (step: TeachStep, item: TeachItem): TeachStep =>
  !step.goal.trim() || goalProblems(step, item).length ? { ...step, goal: step.question } : step;

const keepKeyAnswers = (step: TeachStep, item: TeachItem): TeachStep => {
  if (step.check.kind !== 'accepted') return step;
  const accepted = step.check.accepted.filter((answer) => matchesKey(answer, item));
  return accepted.length ? { ...step, check: { ...step.check, accepted } } : step;
};

export const repairPlan = (plan: TeachPlan, item: TeachItem): TeachPlan => ({
  ...plan,
  steps: plan.steps.map((written, i) => {
    const last = i === plan.steps.length - 1;
    const heard = heardWording(written, item);
    return repairGoal(repairTogether(last ? keepKeyAnswers(heard, item) : heard, item, last), item);
  }),
});
