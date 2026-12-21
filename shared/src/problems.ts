// One problem = all steps (算式 / 答 …) of one printed question. Steps share n.
import { acceptedOf, answerKeyMatch, itemStatus } from './verify';
import { isHelpQuestion } from './help';
import { isVisual, type FigureInfo } from './figure';
import type { GradedItem, Subject } from './types';

export type Problem = {
  question: string; skill: string; right: boolean; err: string; student: string; correct: string;
};

// Only steps marked with a part (算式 / 答) are grouped by n: two sections may both have a "1.".
// R72: within one n, a new sub-question starts when the label ((1), (2) …) changes or a step name repeats (a second
// 第一空), so 2(1) and 2(2) stay apart. Question text is not used: a 答 step often has its own short sentence.
// Keeps first-seen order; no Map.groupBy (older iPad Safari).
const LABEL = /^\s*[(（]\s*(\d+)\s*[)）]\s*/;
type Open = { sub: string; names: string[]; k: number };
const stepKeys = (items: readonly GradedItem[]): string[] => items.reduce<{ keys: string[]; open: Record<string, Open> }>((acc, it, i) => {
  if (!it.part || it.n === undefined) return { ...acc, keys: [...acc.keys, `#${i}`] };
  const [sub, name] = [it.part.match(LABEL)?.[1] ?? '', it.part.replace(LABEL, '')];
  const prev = acc.open[it.n];
  const fresh = !prev || prev.sub !== sub || prev.names.includes(name);
  const cur = fresh ? { sub, names: [name], k: (prev?.k ?? -1) + 1 } : { ...prev, names: [...prev.names, name] };
  return { keys: [...acc.keys, `n${it.n}.${cur.k}`], open: { ...acc.open, [it.n]: cur } };
}, { keys: [], open: {} }).keys;
const groupSteps = (items: readonly GradedItem[]): GradedItem[][] => {
  const keys = stepKeys(items);
  return [...new Set(keys)].map((k) => items.filter((_, i) => keys[i] === k));
};

const longest = (xs: readonly string[]) => xs.reduce((a, b) => (b.length > a.length ? b : a), '');
const answerOf = (s: string) => s.trim() || '空着';
const errOf = (it: GradedItem) => (itemStatus(it) === 'blank' ? 'blank' : it.error_type || 'careless');

const toProblem = (steps: readonly GradedItem[]): Problem => {
  const right = steps.every((it) => itemStatus(it) === 'right');
  const shown = right ? steps : steps.filter((it) => itemStatus(it) !== 'right');
  const single = steps.length === 1;
  const label = (it: GradedItem, v: string) => (single ? v : `${it.part || '第' + it.n + '题'}：${v}`);
  return {
    question: longest(steps.map((it) => it.question)),
    skill: steps.find((it) => it.skill)?.skill ?? '',
    right,
    err: right || !shown[0] ? '' : errOf(shown[0]),
    student: shown.map((it) => label(it, single ? it.student_answer : answerOf(it.student_answer))).join('；'),
    correct: shown.map((it) => label(it, it.correct_answer)).join('；'),
  };
};

// Calculator-suspect steps have no trustworthy answer and are left out.
export const problemsOf = (items: readonly GradedItem[]): Problem[] =>
  groupSteps(items.filter((it) => itemStatus(it) !== 'suspect')).map(toProblem);

export const questionScore = (items: readonly GradedItem[]) => {
  const ps = groupSteps(items);
  return { right: ps.filter((steps) => steps.every((it) => it.is_correct)).length, total: ps.length };
};

export type AttemptInput = {
  knowledgeId?: number; source: 'homework' | 'practice'; subject: Subject; skill: string; question: string; student: string;
  correct: string; right: boolean; err: string; level?: number; worksheetId?: string;
};

const submittedAnswer = (it: GradedItem) => Boolean(it.student_answer.trim())
  && (answerKeyMatch(it.student_answer, it.correct_answer, acceptedOf(it)) || !isHelpQuestion(it.student_answer));

// A photo can be a question for the tutor. Only problems containing a submitted answer count.
// Incomplete multi-step work retains its written steps and the remaining blanks.
const answeredItems = (items: readonly GradedItem[]) => groupSteps(items)
  .filter((steps) => steps.some(submittedAnswer))
  .flatMap((steps) => steps.filter((it) => !it.student_answer.trim() || submittedAnswer(it)));

// The printed-question occurrence of each homework attempt (T107 C figure binding): n plus the sub-question label
// "(1)" when the steps carry one, else ''. Parallel to homeworkAttempts (same grouping, same order, same length);
// undefined for a problem whose steps have no question number.
export type ItemOccurrence = { n: number; part: string; visual?: true }; // visual: a diagram or an unplaced figure (saved as missing without a crop)
const occurrenceOf = ([first]: readonly GradedItem[]): ItemOccurrence | undefined => {
  const label = first?.part?.match(LABEL)?.[1];
  return first?.n === undefined ? undefined : { n: first.n, part: label ? `(${label})` : '' };
};
// One graded item's own occurrence (for matching it to its figure slot); undefined without a question number.
export const itemOccurrence = (it: GradedItem): ItemOccurrence | undefined => occurrenceOf([it]);
export const homeworkOccurrences = (r: { items: readonly GradedItem[] }): (ItemOccurrence | undefined)[] =>
  groupSteps(answeredItems(r.items).filter((it) => itemStatus(it) !== 'suspect')).map((steps) => {
    const occ = occurrenceOf(steps);
    return occ && steps.some((it) => isVisual(it.figure)) ? { ...occ, visual: true as const } : occ;
  });

// figure.attach: every printed-question occurrence whose figure is a diagram or uncertain, steps grouped like an attempt.
// The first step that carries a visual figure speaks for its group (算式 / 答 steps share one picture).
export type VisualOccurrence = ItemOccurrence & { figure: FigureInfo };
export const visualOccurrences = (r: { items: readonly GradedItem[] }): VisualOccurrence[] =>
  groupSteps(r.items).flatMap((steps) => {
    const occ = occurrenceOf(steps);
    const figure = steps.map((it) => it.figure).find(isVisual);
    return occ && figure ? [{ ...occ, figure }] : [];
  });

// One attempt per problem, not per step.
export const homeworkAttempts = (r: { worksheetId: string; subject: Subject; title: string; items: readonly GradedItem[] }): AttemptInput[] =>
  problemsOf(answeredItems(r.items)).map((p) => ({
    source: 'homework', subject: r.subject, skill: p.skill || r.title, question: p.question, student: p.student,
    correct: p.correct, right: p.right, err: p.err, worksheetId: r.worksheetId,
  }));
