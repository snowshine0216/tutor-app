import type { ReadingMistake } from '../api';

// HTTP and voice responses may arrive in either order. Only explicit review can reopen a resolution.
export const rememberReceipt = (history: Record<number, ReadingMistake>, next: ReadingMistake) => {
  const last = history[next.n]?.status;
  if (last === 'review' || (last === 'resolved' && next.status !== 'review')) return history;
  if (last === 'wrong' && next.status === 'help') return history;
  return { ...history, [next.n]: next };
};
