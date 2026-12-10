// Pure helpers for the Check page (grading flow, SPEC §4.1).
import { needsConfirm, truthOf, verifyItem, type GradedItem } from '@tutor/shared';

export type Lang = 'zh' | 'en';
export type RegradeInput = { n: number; question: string; answer: string };
export type RegradeResult = { n: number; is_correct: boolean; correct_answer: string; error_type: string };

export const itemClass = (it: GradedItem, confirmed: boolean): '' | 'unsure' | 'ok' | 'bad' =>
  confirmed ? (it.is_correct ? 'ok' : it.suspect ? 'unsure' : 'bad') : needsConfirm(it) ? 'unsure' : '';

const isMath = (it: GradedItem) => truthOf(it.check) !== null;

// Apply the child's/parent's corrections: math is re-checked by the calculator, other edits go to the model.
export const applyEdits = (items: readonly GradedItem[], edits: Readonly<Record<number, string>>) => {
  const next = items.map((it, i) => {
    const answer = edits[i] ?? it.student_answer;
    const item = verifyItem({ ...it, n: it.n ?? i + 1, student_answer: answer });
    return { item, changed: answer !== it.student_answer };
  });
  return {
    items: next.map((x) => x.item),
    redo: next.filter((x) => x.changed && !isMath(x.item))
      .map(({ item }) => ({ n: item.n ?? 0, question: item.question, answer: item.student_answer })),
  };
};

// The model's verdict never overrides the calculator (CLAUDE.md).
export const mergeRegrade = (items: readonly GradedItem[], results: readonly RegradeResult[]): GradedItem[] =>
  items.map((it) => {
    const r = results.find((x) => x.n === it.n);
    if (!r || it.verified) return it;
    return { ...it, is_correct: r.is_correct, correct_answer: r.correct_answer || it.correct_answer, error_type: r.error_type === 'none' ? '' : r.error_type };
  });

export const explainText = (it: GradedItem, lang: Lang): string =>
  (lang === 'en' ? it.explain_en : it.explain_zh) || it.explain_zh || it.explain_en || '';

export const allRight = (items: readonly GradedItem[]) => items.length > 0 && items.every((x) => x.is_correct);

export type PracticeSeed = { subject: 'math' | 'english'; skill: string; question: string; student: string; correct: string };
export const practiceSeed = (subject: 'math' | 'english', title: string, it: GradedItem): PracticeSeed => ({
  subject, skill: it.skill || title, question: it.question, student: it.student_answer, correct: it.correct_answer,
});

export type Mistake = { question: string; student: string; correct: string };
export type PracticeRequest = { subject: 'math' | 'english'; skill: string; mistakes: Mistake[] };

// Wrong items from the latest checked sheet → the default practice set. Suspect items have no trustworthy answer.
export const practiceFromCheck = (r: { subject: 'math' | 'english'; title: string; items: readonly GradedItem[] }): PracticeRequest | null => {
  const wrong = r.items.filter((it) => !it.is_correct && !it.suspect);
  if (!wrong.length) return null;
  return {
    subject: r.subject,
    skill: r.title || wrong[0].skill || (r.subject === 'math' ? '数学' : 'English'),
    mistakes: wrong.slice(0, 10).map((it) => ({ question: it.question, student: it.student_answer, correct: it.correct_answer })),
  };
};

export type AttemptInput = {
  source: 'homework' | 'practice'; subject: 'math' | 'english'; skill: string; question: string; student: string;
  correct: string; right: boolean; err: string; level?: number; worksheetId?: string;
};

export const homeworkAttempts = (r: { worksheetId: string; subject: 'math' | 'english'; title: string; items: readonly GradedItem[] }): AttemptInput[] =>
  r.items.filter((it) => !it.suspect).map((it) => ({
    source: 'homework', subject: r.subject, skill: it.skill || r.title, question: it.question, student: it.student_answer,
    correct: it.correct_answer, right: it.is_correct, err: it.is_correct ? '' : it.error_type || 'careless', worksheetId: r.worksheetId,
  }));
