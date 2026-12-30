import { norm, numberReply, readChildUtterance, type StepCheck, type TeachItem, type TeachStep, type TeachPlan } from '@tutor/shared';
import { sameTeachAnswer } from '../../../../shared/src/teach/child-options';
import { answerVariants, childVariants } from '../../../../shared/src/teach/child-replies.data';
import { readerCases } from './reader-cases';
import type { ChildIntent, ChildProfile } from './types';

export type ScriptedInput =
  | { type: 'child'; text: string; intent: ChildIntent; expectedStep?: number }
  | { type: 'silence'; elapsedMs: number; intent: 'silence' };

const choose = <T>(choices: readonly T[], seed: string): T =>
  choices[[...seed].reduce((hash, ch) => (hash * 31 + ch.charCodeAt(0)) % 997, 7) % choices.length]!;

const child = (intent: ChildIntent, text: string, expectedStep?: number): ScriptedInput =>
  ({ type: 'child', text, intent, ...(expectedStep === undefined ? {} : { expectedStep }) });

const variant = (intent: keyof typeof childVariants, seed: string) => child(intent, choose(childVariants[intent], seed));

const answerVariant = (answer: string, seed: string): string =>
  choose(/[a-z]/i.test(answer) && !/\p{Script=Han}/u.test(answer) ? answerVariants.en : answerVariants.zh, seed)
    .replace(/是(?=\{\})/, answer.startsWith('是') ? '' : '是').replace('{}', answer);

const keyOf = (check: StepCheck, inChinese = false) => {
  if (check.kind === 'calc') return String(check.expected);
  return (inChinese ? check.accepted.find((a) => /\p{Script=Han}/u.test(a)) : undefined) ?? check.accepted[0] ?? '';
};

const wrongReply = (check: StepCheck, item: TeachItem, seed: string): ScriptedInput => {
  const expected = check.kind === 'calc' ? check.expected : null;
  const oneMore = typeof expected === 'number' ? expected + 1 : null;
  const candidates = check.kind === 'accepted' ? check.wrong ?? []
    : oneMore === null ? ['<', '>', '='].filter((s) => s !== expected) : [String(oneMore), String(oneMore + 1)];
  const key = [item.correctAnswer, ...item.acceptedAnswers ?? []];
  const wrong = candidates.find((candidate) => !key.some((answer) => sameTeachAnswer(candidate, answer)));
  return wrong ? child('wrong', answerVariant(wrong, seed)) : variant('dont_know', seed);
};

const fitsCheck = (check: StepCheck, key: string): boolean => check.kind === 'calc' ?
  sameTeachAnswer(key, String(check.expected)) : check.accepted.some((accepted) => sameTeachAnswer(accepted, key));

const wrongOnce = (plan: TeachPlan, item: TeachItem, seed: string): ScriptedInput[] => {
  const first = plan.steps[0]!;
  const wrong = wrongReply(first.check, item, seed);
  if (!first.hintCheck) return [wrong];
  const key = keyOf(first.hintCheck);
  const fitsStep = fitsCheck(first.check, key);
  const early = !fitsStep && [item.correctAnswer, ...item.acceptedAnswers ?? []].some((answer) => sameTeachAnswer(answer, key));
  return [wrong, child(fitsStep ? 'right' : early ? 'early_final' : 'hint_right', answerVariant(key, seed), 0)];
};

const firstEvents = (profile: ChildProfile, plan: TeachPlan, item: TeachItem, seed: string): ScriptedInput[] => {
  const first = plan.steps[0]!;
  switch (profile) {
    case 'wrong_once': return wrongOnce(plan, item, seed);
    case 'stuck_one_step': return [wrongReply(first.check, item, seed), ...[1, 2].map((i) => variant('dont_know', seed + i))];
    case 'does_not_understand_en': return [variant('dont_understand', seed)];
    case 'ack_only': return [child('ack_only', childVariants.ack_only[0]), child('ack_only', choose(childVariants.ack_only.slice(1), seed))];
    case 'interrupts_why': return [variant('question', seed)];
    case 'off_topic': return [variant('off_topic', seed)];
    case 'silent': return [{ type: 'silence', elapsedMs: 8000, intent: 'silence' }];
    default: return [];
  }
};

const earlyCouldAdvanceFirst = (plan: TeachPlan, key: string): boolean => {
  const check = plan.steps[0]!.check;
  const numeric = numberReply(key);
  if (check.kind === 'calc') return key === String(check.expected) || numeric === check.expected;
  return check.accepted.some((a) => norm(a) === norm(key) || (numeric !== null && numberReply(a) === numeric));
};

export const readerChildIds: readonly string[] = ['m1:always_right', 'm4:off_topic', 'e2:always_right'];

const scriptedRight = (step: TeachStep, key: string, item: TeachItem, seed: string, index: number) => {
  if (index !== 1 || !readerChildIds.includes(seed)) return answerVariant(key, `${seed}:${index}`);
  const example = readerCases.find((entry) => entry.right && entry.said === key &&
    readChildUtterance(entry.reply, step, item).kind === 'unclear');
  return example?.reply ?? `我写在小纸条上了，⟦${key}⟧`;
};

export const scriptedChildTurns = (profile: ChildProfile, plan: TeachPlan, item: TeachItem, seed = `${item.id}:${profile}`): ScriptedInput[] => {
  if (profile === 'early_final' && !earlyCouldAdvanceFirst(plan, item.correctAnswer)) {
    return [child('early_final', item.correctAnswer, 0), child('how_reply', '我先看了题目')];
  }
  const intro = firstEvents(profile, plan, item, seed);
  if (intro.at(-1)?.intent === 'early_final') return [...intro, child('how_reply', '我先看了题目')];
  const startAt = profile === 'stuck_one_step' || intro.some((turn) => turn.intent === 'right') ? 1 : 0;
  const answers = plan.steps.slice(startAt).map((step, i) =>
    child('right', scriptedRight(step, keyOf(step.check, profile === 'does_not_understand_en' && i === 0), item, seed, startAt + i), startAt + i));
  return [...intro, ...answers, child('closing_reply', '我先看了题目')];
};
