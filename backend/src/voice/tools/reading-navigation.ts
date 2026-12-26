import type { KeyedLesson, KeyedQuestion } from '../../brain/reading';
import { STALE_FOCUS_NEXT } from './reading-method';

export const normalizedOrder = (lesson: KeyedLesson, order?: readonly number[]): number[] => {
  const valid = new Set(lesson.questions.map((q) => q.n));
  const picked = (order ?? []).filter((n, i, arr) => valid.has(n) && arr.indexOf(n) === i);
  const rest = lesson.questions.map((q) => q.n).filter((n) => !picked.includes(n));
  return [...picked, ...rest];
};

export const nextQuestionOf = (lesson: KeyedLesson, order: readonly number[], focus?: number): KeyedQuestion | undefined => {
  const curN = focus !== undefined && order.includes(focus) ? focus : order[0];
  const idx = order.indexOf(curN);
  const nextN = idx >= 0 ? order[idx + 1] : undefined;
  return nextN === undefined ? undefined : lesson.questions.find((q) => q.n === nextN);
};

// Keep a batch's own moves valid, even when another tool in it takes time.
export const batchAdvance = <T>(focus: () => number | undefined, revision: () => number, advance: () => T) => {
  let at = focus();
  let started = revision();
  return () => {
    if (focus() !== at || revision() !== started) return { moved: false, next: STALE_FOCUS_NEXT };
    const result = advance();
    at = focus();
    started = revision();
    return result;
  };
};
