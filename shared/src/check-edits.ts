import { acceptedOf, answerKeyMatch, truthOf, verifyItem } from './verify';
import type { GradedItem } from './types';

export type RegradeResult = { i?: number; n: number; is_correct: boolean; correct_answer: string; error_type: string };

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

