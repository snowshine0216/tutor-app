// Pure recording policy. A correction never replaces a nonempty first answer.
import type { Attempt, AttemptInput } from './attempts';

export type ReadingObservation =
  | { kind: 'ignore' }
  | { kind: 'review' }
  | { kind: 'help' }
  | { kind: 'answer'; answer: string; right: boolean };

export type ReadingDecision =
  | { kind: 'ignore' }
  | { kind: 'create'; input: AttemptInput }
  | { kind: 'fill' | 'review' | 'refresh'; attempt: Attempt; notify: boolean; touchDate?: boolean };

export const decideReadingAttempt = (
  observation: ReadingObservation,
  input: AttemptInput,
  session: Attempt | undefined,
  prior: Attempt | undefined,
): ReadingDecision => {
  if (observation.kind === 'ignore' || session?.deleted) return { kind: 'ignore' };
  if (session) {
    if (observation.kind === 'review') {
      return { kind: 'review', attempt: { ...session, right: false, err: session.right ? 'review' : session.err }, notify: true, touchDate: session.right };
    }
    if (observation.kind === 'answer' && !session.student) {
      return { kind: 'fill', attempt: { ...session, student: observation.answer, right: observation.right,
        err: observation.right ? 'help' : 'wrong' }, notify: !observation.right };
    }
    return { kind: 'ignore' };
  }
  if (observation.kind === 'answer' && observation.right) return { kind: 'ignore' };
  if (prior) {
    return { kind: 'refresh', attempt: { ...prior, failCount: (prior.failCount ?? 1) + 1,
      student: prior.student || input.student, err: prior.student ? prior.err : input.student ? 'wrong' : prior.err || 'blank' }, notify: true };
  }
  return { kind: 'create', input };
};
