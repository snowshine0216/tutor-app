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

// The occurrence of each homework attempt (T107 figure binding). An occurrence is identified by `occ`, the id the server
// stamped on the item when it read the photo (occurrenceIds, below); n and the "(1)" label are display data only, because
// two sections may both print "1." and a figure item may carry no number. Parallel to homeworkAttempts (same grouping,
// same order, same length); undefined for an item with no stamped id (an old recording).
export type ItemOccurrence = { occ: number; n?: number; part: string; visual?: true }; // visual: a diagram or an unplaced figure (saved as missing without a crop)
const occurrenceOf = ([first]: readonly GradedItem[]): ItemOccurrence | undefined => {
  const label = first?.part?.match(LABEL)?.[1];
  return first?.occ === undefined ? undefined : { occ: first.occ, ...(first.n === undefined ? {} : { n: first.n }), part: label ? `(${label})` : '' };
};

// Assigned once, over the whole parsed result and before any filtering or grouping: an item's occurrence id is the index
// of the first step of its printed question, so the steps (算式 / 答) of one question share an id and nothing else does.
export const occurrenceIds = (items: readonly GradedItem[]): number[] => {
  const keys = stepKeys(items);
  return keys.map((k) => keys.indexOf(k));
};
export const stampOccurrences = <T extends GradedItem>(items: readonly T[]): T[] => {
  const ids = occurrenceIds(items);
  return items.map((it, i) => ({ ...it, occ: ids[i] }));
};

// What the server records when it reads a photo: one row per item, so a later save can prove that an occurrence id
// and the question it names belong together (n and part are the first step's, for display).
export type OccurrenceRow = { occ: number; n: number; part: string; question: string; visual?: boolean };
export const occurrenceRows = (items: readonly GradedItem[]): OccurrenceRow[] => {
  const heads = new Map(items.flatMap((it) => (it.occ === undefined ? [] : [[it.occ, occurrenceOf([it])] as const])).toReversed());
  const visual = new Set(items.flatMap((it) => (it.occ !== undefined && isVisual(it.figure) ? [it.occ] : [])));
  return items.flatMap((it) => {
    const head = it.occ === undefined ? undefined : heads.get(it.occ);
    return head ? [{ occ: head.occ, n: head.n ?? 0, part: head.part, question: it.question, ...(visual.has(head.occ) ? { visual: true } : {}) }] : [];
  });
};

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

// What the browser hands the voice tools after grading (gradeForTool): the sheet with its server-stamped occurrence ids and
// without any figure region. Which occurrences are visual is the server's own record (figure_occurrences), never this payload.
type GradedSheet = { worksheetId: string; subject: Subject; title: string; items: readonly GradedItem[]; rightOptions?: string[]; notes?: string[]; points?: import('./learning').StudyPoint[]; skipped?: string[] };
export const voiceSheetOf = (r: GradedSheet) => ({
  worksheetId: r.worksheetId, subject: r.subject, title: r.title, rightOptions: r.rightOptions,
  ...(r.notes?.length ? { notes: r.notes } : {}), ...(r.points?.length ? { points: r.points } : {}), items: r.items.map(({ figure: _figure, ...it }) => it), skipped: r.skipped ?? [],
});
