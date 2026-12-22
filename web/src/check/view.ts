// Pure helpers for the Check page (grading flow, SPEC §4.1).
import { acceptedOf, answerKeyMatch, SUBJECT_LABELS, itemStatus, needsConfirm, problemsOf, truthOf, verifyItem, type GradedItem, type Subject } from '@tutor/shared';

export { questionScore, homeworkAttempts, type AttemptInput } from '@tutor/shared';

export type Lang = 'zh' | 'en';
export type RegradeResult = { i?: number; n: number; is_correct: boolean; correct_answer: string; error_type: string };

const CLASS = { right: 'ok', wrong: 'bad', blank: 'blank', suspect: 'unsure' } as const;
const MARK = { right: '✓', wrong: '✗', blank: '○', suspect: '?' } as const;

export const itemClass = (it: GradedItem, confirmed: boolean): '' | 'unsure' | 'ok' | 'bad' | 'blank' =>
  confirmed ? CLASS[itemStatus(it)] : needsConfirm(it) ? 'unsure' : '';

// A blank is "not written yet" (grey ○), never a red cross.
export const markOf = (it: GradedItem): string => MARK[itemStatus(it)];

// Steps of one question (算式 / 答) share n and question: show the text once.
export const showQuestion = (items: readonly GradedItem[], i: number): boolean =>
  i === 0 || items[i - 1].n !== items[i].n || items[i - 1].question !== items[i].question;

export const skippedNote = (skipped: readonly string[], lang: Lang): string => {
  if (!skipped.length) return '';
  const list = skipped.join(lang === 'en' ? '; ' : '；');
  return lang === 'en'
    ? `${skipped.length} question${skipped.length > 1 ? 's were' : ' was'} cut off and not marked: ${list}. Please take another photo.`
    : `有 ${skipped.length} 道题没拍全，没有批改：${list}。请重新拍一张。`;
};

// Unanswered questions can be explained and practised without adding an answer-history record.
export const needsHelp = (it: GradedItem): boolean => { const s = itemStatus(it); return s === 'wrong' || s === 'blank'; };


const checkedByCode = (it: GradedItem) => truthOf(it.check) !== null || it.check?.kind === 'match';

// The regrade sees the key and its accepted forms, so 大小 is not re-marked wrong against size (B1), and the printed
// options, so a choice is marked against the choices (R64).
const keyOf = (it: GradedItem) => ({
  ...(it.correct_answer ? { correct_answer: it.correct_answer } : {}),
  ...(it.accepted_answers?.length ? { accepted_answers: it.accepted_answers } : {}),
  ...(it.options?.length ? { options: it.options } : {}),
});

// Apply the child's/parent's corrections: math is re-checked by the calculator, other edits go to the model.
export const applyEdits = (items: readonly GradedItem[], edits: Readonly<Record<number, string>>) => {
  const next = items.map((it, i) => {
    const answer = edits[i] ?? it.student_answer;
    const checked = verifyItem({ ...it, n: it.n ?? i + 1, student_answer: answer });
    const changed = answer !== it.student_answer;
    // A non-maths edit that matches the answer key is right without a model call (pinyin: shu4 = shù).
    const keyOk = changed && !checkedByCode(checked) && answerKeyMatch(answer, it.correct_answer, acceptedOf(it));
    return { i, item: keyOk ? { ...checked, is_correct: true, error_type: '' } : checked, changed, keyOk };
  });
  return {
    items: next.map((x) => x.item),
    redo: next.filter((x) => x.changed && !x.keyOk && !checkedByCode(x.item))
      .map(({ i, item }) => ({ i, n: item.n ?? 0, ...(item.part ? { part: item.part } : {}), question: item.question, answer: item.student_answer, ...keyOf(item) })),
  };
};

// R64: a result belongs to the item at its position; n alone is shared by the blanks of one question.
const resultFor = (results: readonly RegradeResult[], it: GradedItem, at: number) =>
  results.some((x) => x.i !== undefined) ? results.find((x) => x.i === at) : results.find((x) => x.n === it.n);

// The model's verdict never overrides the calculator (CLAUDE.md).
export const mergeRegrade = (items: readonly GradedItem[], results: readonly RegradeResult[]): GradedItem[] =>
  items.map((it, at) => {
    const r = resultFor(results, it, at);
    if (!r || it.verified) return it;
    return { ...it, is_correct: r.is_correct, correct_answer: r.correct_answer || it.correct_answer, error_type: r.error_type === 'none' ? '' : r.error_type };
  });

export const explainText = (it: GradedItem, lang: Lang): string =>
  (lang === 'en' ? it.explain_en : it.explain_zh) || it.explain_zh || it.explain_en || '';

export const allRight = (items: readonly GradedItem[]) => items.length > 0 && items.every((x) => x.is_correct);

export type PracticeSeed = { subject: Subject; skill: string; question: string; student: string; correct: string };
export const practiceSeed = (subject: Subject, title: string, it: GradedItem): PracticeSeed => ({
  subject, skill: it.skill || title, question: it.question, student: it.student_answer, correct: it.correct_answer,
});

export type Mistake = { question: string; student: string; correct: string };
export type PracticeRequest = { subject: Subject; skill: string; mistakes: Mistake[] };

// Wrong problems from the latest checked sheet → the default practice set (full question + the wrong steps).
export const practiceFromCheck = (r: { subject: Subject; title: string; items: readonly GradedItem[] }): PracticeRequest | null => {
  const wrong = problemsOf(r.items).filter((p) => !p.right);
  if (!wrong.length) return null;
  return {
    subject: r.subject,
    skill: r.title || wrong[0].skill || SUBJECT_LABELS[r.subject][0],
    mistakes: wrong.slice(0, 10).map(({ question, student, correct }) => ({ question, student, correct })),
  };
};

// D27: explanations come from /api/explain after the marks, keyed by the reading so an edited answer gets a new one.
export type Explanation = { explain_zh?: string; explain_en?: string; hint_zh?: string; hint_en?: string };
export type Explanations = Readonly<Record<string, Explanation>>;

// n is left out: the confirm step fills in a missing n, which must not look like a new reading (review 2026-12-10).
// The printed choices and the skill are part of the question: they decide its note, so also its explanation (F08).
export const exKey = (it: GradedItem): string =>
  JSON.stringify([it.part ?? '', it.question, it.student_answer.trim(), it.correct_answer, it.options ?? [], it.skill ?? '']);

export const toExplain = (items: readonly GradedItem[], have: Explanations, pending: readonly string[]): GradedItem[] => {
  const seen = new Set([...Object.keys(have), ...pending]);
  return items.filter((it) => {
    const k = exKey(it);
    if (!needsHelp(it) || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

export const explainInput = (it: GradedItem) => ({
  question: it.question, student: it.student_answer, correct: it.correct_answer,
  ...(it.part ? { part: it.part } : {}), ...(it.skill ? { skill: it.skill } : {}), // the skill finds her notes (F08)
  ...(it.options?.length ? { options: it.options } : {}), // her printed choices, to choose the note (F08)
});

export const withExplanations = (items: readonly GradedItem[], have: Explanations): GradedItem[] =>
  items.map((it) => { const e = have[exKey(it)]; return e ? { ...it, ...e } : it; });
