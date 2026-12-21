import type { ReadingMistake } from '../api';

export type ReviewResponse = { saved?: boolean; id?: string; mistake?: ReadingMistake };

// HTTP and voice responses may arrive in either order. Only explicit review can reopen a resolution.
export const rememberReceipt = (history: Record<number, ReadingMistake>, next: ReadingMistake) => {
  const last = history[next.n]?.status;
  if (last === 'review' || (last === 'resolved' && next.status !== 'review')) return history;
  if (last === 'wrong' && next.status === 'help') return history;
  return { ...history, [next.n]: next };
};

// The one place that says who saved a question. `updated` only describes a database operation, so it is ignored here.
export const receiptLabel = (receipt?: ReadingMistake | null): string | null => {
  if (receipt?.status === 'review') return '已手动加入学习情况';
  return receipt?.status === 'help' || receipt?.status === 'wrong' ? '已自动加入学习情况' : null;
};

// A manual save counts only with a server receipt for this lesson and this question.
export const confirmedReview = (res: ReviewResponse, id: string, n: number, question: string): ReadingMistake | null => {
  const m = res.mistake;
  return res.saved === true && res.id === id && m?.status === 'review' && m.n === n && m.question === question ? m : null;
};
