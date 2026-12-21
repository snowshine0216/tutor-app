// Pure recording policy. A correction never replaces a nonempty first answer.
import type { Attempt, AttemptInput } from './attempts';

export type ReadingObservation =
  | { kind: 'ignore' }
  | { kind: 'review'; solved?: string }
  | { kind: 'help'; solved?: string }
  | { kind: 'answer'; answer: string; right: boolean };

export type ReadingDecision =
  | { kind: 'ignore' }
  | { kind: 'create'; input: AttemptInput }
  | { kind: 'fill' | 'review' | 'refresh'; attempt: Attempt; notify: boolean; touchDate?: boolean };

// An explicit manual review is kept across lessons: a later refresh or answer never turns it back into help or wrong.
const refreshedErr = (observation: ReadingObservation, input: AttemptInput, prior: Attempt): string => {
  if (prior.err === 'review' || (observation.kind === 'review' && !prior.student)) return 'review';
  return prior.student ? prior.err : input.student ? 'wrong' : prior.err || 'blank';
};

export const decideReadingAttempt = (
  observation: ReadingObservation,
  input: AttemptInput,
  session: Attempt | undefined,
  prior: Attempt | undefined,
): ReadingDecision => {
  if (observation.kind === 'ignore' || session?.deleted) return { kind: 'ignore' };
  if (session) {
    if (observation.kind === 'review') {
      return { kind: 'review', attempt: { ...session, right: false, err: session.right || !session.student ? 'review' : session.err }, notify: true, touchDate: session.right };
    }
    if (observation.kind === 'answer' && !session.student) {
      return { kind: 'fill', attempt: { ...session, student: observation.answer, right: observation.right && session.err !== 'review',
        err: observation.right ? (session.err === 'review' ? 'review' : 'help') : 'wrong' }, notify: true };
    }
    return { kind: 'ignore' };
  }
  if (observation.kind === 'answer' && observation.right) return { kind: 'ignore' };
  // A request for an explanation cannot increment an older failed attempt.
  if (observation.kind === 'help') {
    if (observation.solved) return { kind: 'create', input: { ...input, student: observation.solved, right: true, err: 'help' } };
    if (prior) return { kind: 'ignore' };
  }
  if (prior) {
    return { kind: 'refresh', attempt: { ...prior, failCount: (prior.failCount ?? 1) + 1,
      student: prior.student || input.student, err: refreshedErr(observation, input, prior) }, notify: true };
  }
  return { kind: 'create', input };
};
