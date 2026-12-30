import type { ReadingMistake } from '../api';

export type ReviewResponse = { saved?: boolean; id?: string; mistake?: ReadingMistake };

// Only a manual review receipt is stored; an existing review or a non-review value cannot overwrite it.
export const rememberReceipt = (history: Record<number, ReadingMistake>, next: ReadingMistake) => {
  if (next.status !== 'review' || history[next.n]?.status === 'review') return history;
  return { ...history, [next.n]: next };
};

// The one place that says who saved a question. `updated` only describes a database operation, so it is ignored here.
export const receiptLabel = (receipt?: ReadingMistake | null): string | null =>
  receipt?.status === 'review' ? '已手动加入学习情况' : null;

// A manual save counts only with a server receipt for this lesson and this question.
export const confirmedReview = (res: ReviewResponse, id: string, n: number, question: string): ReadingMistake | null => {
  const m = res.mistake;
  return res.saved === true && res.id === id && m?.status === 'review' && m.n === n && m.question === question ? m : null;
};
