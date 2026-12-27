// Pure validator for a teaching plan before the child hears anything (SPEC §4.3).
import type { NumberRule } from '../grades';
import { hasChinese } from '../practice-diversity';
import { answerKeyMatch, evalExpr, normCmp, plausible, toNum, truthOf } from '../verify';
import {
  ackLine, clarifyLine, closingLine, endDontKnowLine, endLine, englishZhLine,
  missTwiceLine, nextLine, silenceLine, softMissLine, startLine, stepQuestion, togetherAdvanceLine,
} from './lines';
import {
  checkSpokenLine, countQuestions, hasFalseEquation, leaksFinalAnswer,
  mentionsEnglishKeyWord, mentionsLearned, splitSentences, SPOKEN_LIMITS, translatesWholeEnglishQuestion,
} from './utterance';
import { MAX_PLAN_STEPS, MIN_PLAN_STEPS, type NoteState, type TalkLanguage, type TeachItem, type TeachPlan, type TeachStep } from './types';

const stepTexts = (s: TeachStep) => [s.question, s.hint, s.together, s.questionZh ?? '', s.hintZh ?? '', s.togetherZh ?? ''];

const calcCheckProblem = (step: TeachStep, i: number, rule?: NumberRule): string[] => {
  if (step.check.kind !== 'calc') return step.check.accepted.length ? [] : [`step ${i + 1}: accepted answers empty`];
  const val = evalExpr(step.check.expr);
  if (val === null || !plausible(val, rule)) return [`step ${i + 1}: calculation "${step.check.expr}" is outside the grade pack number rule`];
  return val === step.check.expected ? [] : [`step ${i + 1}: calculation "${step.check.expr}" = ${val}, expected ${step.check.expected}`];
};

const togetherProblems = (text: string | undefined, label: string): string[] =>
  text && (countQuestions(text) !== SPOKEN_LIMITS.noQuestions || splitSentences(text).length !== SPOKEN_LIMITS.togetherSentences)
    ? [`${label} must be one statement without a question`] : [];

const stepStructureProblems = (step: TeachStep, i: number, item: TeachItem, rule?: NumberRule): string[] => [
  ...(!step.goal.trim() || !step.question.trim() || !step.hint.trim() || !step.together.trim() ? [`step ${i + 1}: empty required field`] : []),
  ...(countQuestions(step.question) === SPOKEN_LIMITS.questions ? [] : [`step ${i + 1}: expected exactly 1 question, got ${countQuestions(step.question)}`]),
  ...(countQuestions(step.hint) === SPOKEN_LIMITS.questions ? [] : [`step ${i + 1}: hint must be exactly 1 question, got ${countQuestions(step.hint)}`]),
  ...(item.kind === 'english' && !step.questionZh?.trim() ? [`step ${i + 1}: English item requires questionZh`] : []),
  ...(item.kind === 'english' && !step.hintZh?.trim() ? [`step ${i + 1}: English item requires hintZh`] : []),
  ...(item.kind === 'english' && !step.togetherZh?.trim() ? [`step ${i + 1}: English item requires togetherZh`] : []),
  ...(item.kind === 'english' && step.questionZh && countQuestions(step.questionZh) !== SPOKEN_LIMITS.questions ? [`step ${i + 1}: questionZh must be exactly 1 question`] : []),
  ...(item.kind === 'english' && step.hintZh && countQuestions(step.hintZh) !== SPOKEN_LIMITS.questions ? [`step ${i + 1}: hintZh must be exactly 1 question`] : []),
  ...togetherProblems(step.together, `step ${i + 1}: together`),
  ...togetherProblems(step.togetherZh, `step ${i + 1}: togetherZh`),
  ...calcCheckProblem(step, i, rule),
  ...stepTexts(step).flatMap((t) => (t && hasFalseEquation(t) ? [`step ${i + 1}: false calculation in "${t}"`] : [])),
];

const expectedMatchesItem = (last: TeachStep, item: TeachItem): boolean => {
  const truth = truthOf(item.check);
  if (last.check.kind === 'calc') {
    if (typeof truth === 'number') return last.check.expected === truth;
    if (typeof truth === 'string') return String(last.check.expected) === truth;
    return toNum(item.correctAnswer) === last.check.expected;
  }
  const targets = [item.correctAnswer, ...(item.acceptedAnswers ?? [])];
  if (truth !== null) return last.check.accepted.some((a) => (typeof truth === 'number' ? toNum(a) === truth : normCmp(a) === truth));
  return last.check.accepted.some((a) => targets.some((t) => answerKeyMatch(a, t)));
};

const noteProblems = (plan: TeachPlan, item: TeachItem): string[] => {
  const validNote = Boolean(plan.noteFits && item.note && plan.noteId === item.note.id);
  const idProblem = plan.noteFits
    ? (validNote ? [] : ['noteFits is true but noteId does not match item note'])
    : (plan.noteId === null ? [] : ['noteFits is false but noteId is not null']);
  const learnedAllowed = validNote && item.note?.state === 'learned';
  const allText = [plan.whyWrong, plan.closingQuestion, ...plan.steps.flatMap(stepTexts)];
  const learnedProblem = !learnedAllowed && allText.some(mentionsLearned) ? ['plan says 我们学过 without a learned note'] : [];
  const topic = item.note?.topic ?? '';
  const namesLearned = !learnedAllowed || plan.steps.some((s) => {
    const both = `${s.question}${s.questionZh ?? ''}`;
    return mentionsLearned(both) && both.includes(topic);
  });
  return [...idProblem, ...learnedProblem, ...(namesLearned ? [] : [`learned note "${topic}" must be named with 我们学过 in a step`])];
};

const earlyLeakProblems = (plan: TeachPlan, item: TeachItem): string[] => {
  const whyProblem = leaksFinalAnswer(plan.whyWrong, item) ? ['whyWrong leaks the final answer'] : [];
  const earlier = plan.steps.slice(0, -1).flatMap((s, i) =>
    stepTexts(s).filter((t) => leaksFinalAnswer(t, item)).map(() => `step ${i + 1}: leaks final answer early`));
  return [...whyProblem, ...earlier];
};

const kindProblems = (plan: TeachPlan, item: TeachItem): string[] => {
  const first = plan.steps[0];
  if (!first) return [];
  if (item.kind === 'math_en') {
    return [
      ...(translatesWholeEnglishQuestion(first.question, item) ? ['step 1: translates the whole English question'] : []),
      ...(mentionsEnglishKeyWord(first.question, item) ? [] : ['step 1: maths in English must start with English key words']),
    ];
  }
  return item.kind === 'english' && hasChinese(first.question) ? ['step 1: English question must start in English'] : [];
};

const closingProblems = (plan: TeachPlan): string[] => [
  ...(countQuestions(plan.closingQuestion) === SPOKEN_LIMITS.questions ? [] : [`closingQuestion: expected 1 question, got ${countQuestions(plan.closingQuestion)}`]),
  ...(hasFalseEquation(plan.closingQuestion) ? ['closingQuestion: false calculation'] : []),
  ...(hasFalseEquation(plan.whyWrong) ? ['whyWrong: false calculation'] : []),
];

const checkLine = (label: string, text: string, ctx: Parameters<typeof checkSpokenLine>[1]): string[] =>
  checkSpokenLine(text, ctx).map((p) => `${label}: ${p}`);

const stepLineProblems = (plan: TeachPlan, item: TeachItem, step: TeachStep, i: number, lang: TalkLanguage, noteState: NoteState | 'none'): string[] => {
  const isLast = i === plan.steps.length - 1;
  const ctx = { item, language: lang, isLastStep: isLast, answerRevealed: false, noteState, understandingDone: i > 0 };
  const q = stepQuestion(step, lang);
  const nextStep = isLast ? null : plan.steps[i + 1]!;
  return [
    ...(i === 0 ? checkLine(`start/${lang}`, startLine(item, step, lang), ctx) : checkLine(`step ${i + 1} next/${lang}`, nextLine(step, lang), ctx)),
    ...checkLine(`step ${i + 1} soft_miss/${lang}`, softMissLine(step, lang), ctx),
    ...checkLine(`step ${i + 1} miss_twice/${lang}`, missTwiceLine(item, step, lang), ctx),
    ...checkLine(`step ${i + 1} together/${lang}`, togetherAdvanceLine(step, nextStep, plan.closingQuestion, lang), { ...ctx, isLastStep: isLast || i + 1 === plan.steps.length - 1, answerRevealed: isLast }),
    ...checkLine(`step ${i + 1} silence/${lang}`, silenceLine(q, lang), ctx),
    ...checkLine(`step ${i + 1} unclear/${lang}`, clarifyLine(q, lang), ctx),
    ...checkLine(`step ${i + 1} ack/${lang}`, ackLine(q, lang), ctx),
    ...(item.kind === 'english' && lang === 'zh' ? checkLine(`step ${i + 1} english_zh`, englishZhLine(step), ctx) : []),
  ];
};

const spokenLineProblems = (plan: TeachPlan, item: TeachItem): string[] => {
  const first = plan.steps[0];
  if (!first) return [];
  const noteState: NoteState | 'none' = plan.noteFits && item.note && plan.noteId === item.note.id ? item.note.state : 'none';
  const topic = noteState !== 'none' ? item.note?.topic : undefined;
  const langs: TalkLanguage[] = item.kind === 'english' ? ['en', 'zh'] : ['zh'];
  return langs.flatMap((lang) => {
    const endCtx = { item, language: lang, isLastStep: true, answerRevealed: true, noteState, understandingDone: true };
    return [
      ...plan.steps.flatMap((s, i) => stepLineProblems(plan, item, s, i, lang, noteState)),
      ...checkLine(`closing/${lang}`, closingLine(item, plan.closingQuestion, false, lang), endCtx),
      ...checkLine(`closing_together/${lang}`, closingLine(item, plan.closingQuestion, true, lang), endCtx),
      ...checkLine(`end/${lang}`, endLine(item, topic, lang), { ...endCtx, allowNoQuestion: true }),
      ...checkLine(`end_dont_know/${lang}`, endDontKnowLine(item, first, lang), { ...endCtx, allowNoQuestion: true }),
    ];
  });
};

export const planProblems = (plan: TeachPlan, item: TeachItem, rule?: NumberRule): string[] => {
  const count = plan.steps.length;
  const last = plan.steps[count - 1];
  return [
    ...(count < MIN_PLAN_STEPS || count > MAX_PLAN_STEPS ? [`plan must have ${MIN_PLAN_STEPS} to ${MAX_PLAN_STEPS} steps (got ${count})`] : []),
    ...plan.steps.flatMap((s, i) => stepStructureProblems(s, i, item, rule)),
    ...(last && !expectedMatchesItem(last, item) ? ['last step does not give the right final answer'] : []),
    ...closingProblems(plan),
    ...noteProblems(plan, item),
    ...earlyLeakProblems(plan, item),
    ...kindProblems(plan, item),
    ...spokenLineProblems(plan, item),
  ];
};
