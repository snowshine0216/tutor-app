// Pure recording policy. A correction never replaces a nonempty first answer.
import type { Attempt } from './attempts';

export type ReadingObservation =
  | { kind: 'ignore' }
  | { kind: 'review'; solved?: string }
  | { kind: 'help'; solved?: string }
  | { kind: 'answer'; answer: string; right: boolean };

type Outcome = 'right' | 'wrong' | 'blank' | 'help';
type Action = { kind: 'create' } | { kind: 'fill' | 'review' | 'refresh'; attempt: Attempt; touchDate?: boolean };
type Write = { action: Action; outcome: Outcome; classification?: string };
export type ReadingDecision = Write & { manual: boolean };

export const storedErr = ({ outcome, classification, manual }: ReadingDecision) => manual ? 'review' : classification ?? outcome;

const firstOutcome = (row: Attempt): Outcome => !row.student ? 'blank' : row.right ? 'help' : 'wrong';

const inSession = (event: ReadingObservation, session: Attempt): Write | null => {
  if (event.kind === 'review') {
    return { action: { kind: 'review', attempt: session, touchDate: session.right }, outcome: firstOutcome(session) };
  }
  if (event.kind !== 'answer' || session.student) return null;
  const attempt = { ...session, student: event.answer };
  return { action: { kind: 'fill', attempt }, outcome: event.right ? 'help' : 'wrong' };
};

const newSession = (event: Exclude<ReadingObservation, { kind: 'ignore' }>, prior?: Attempt): Write | null => {
  if (event.kind === 'answer' && event.right) return null;
  if (event.kind === 'help' && event.solved) return { action: { kind: 'create' }, outcome: 'help' };
  if (event.kind === 'help' && prior) return null;
  const student = event.kind === 'answer' ? event.answer : event.solved ?? '';
  const outcome: Outcome = event.kind === 'answer' ? 'wrong' : student ? 'right' : 'blank';
  if (!prior) return { action: { kind: 'create' }, outcome };
  const attempt = { ...prior, student: prior.student || student, failCount: (prior.failCount ?? 1) + 1 };
  const first = prior.student ? { outcome: firstOutcome(prior), classification: prior.err } : { outcome };
  return { action: { kind: 'refresh', attempt }, ...first };
};

export const decideReadingAttempt = (
  event: ReadingObservation, session?: Attempt, prior?: Attempt,
): ReadingDecision | null => {
  if (event.kind === 'ignore' || session?.deleted) return null;
  const write = session ? inSession(event, session) : newSession(event, prior);
  const manual = event.kind === 'review' || !!session?.manual || !!prior?.manual;
  return write && { ...write, manual };
};
