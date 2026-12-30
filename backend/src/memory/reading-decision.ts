// Pure recording policy for 记为待复习题. A manual review never drops a stored student answer.
import type { Attempt } from './attempts';

export type ReadingDecision =
  | { action: { kind: 'create' } }
  | { action: { kind: 'review'; attempt: Attempt; touchDate: boolean } }
  | { action: { kind: 'refresh'; attempt: Attempt } };

export const decideReadingAttempt = (session?: Attempt, prior?: Attempt): ReadingDecision | null => {
  if (session?.deleted) return null;
  if (session) return { action: { kind: 'review', attempt: session, touchDate: session.right } };
  if (!prior) return { action: { kind: 'create' } };
  return { action: { kind: 'refresh', attempt: { ...prior, failCount: (prior.failCount ?? 1) + 1 } } };
};
