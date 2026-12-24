// The confirm step of a non-letter 拍照读题 turn: what the tutor asks and what a reply to that question does.
import type { Subject } from '@tutor/shared';
import { AFFIRMATION, DECLINE } from './reading-action';

export type ConfirmReason = 'ambiguous' | 'negated' | 'uncertain';

type Pending = { pendingCandidate?: string; pendingReason?: ConfirmReason };
type ConfirmStep =
  | { kind: 'grade'; answer: string }
  | { kind: 'say'; speak: string; pending?: string }
  | { kind: 'skip' | 'pass' };

export const confirmPrompt = (subject: Subject, candidate: string, reason: ConfirmReason = 'uncertain'): string => {
  if (reason === 'ambiguous') {
    return subject === 'english'
      ? 'You mentioned more than one answer—which single one do you choose?'
      : '你说了不止一个答案，你最终选哪一个呢？';
  }
  return subject === 'english'
    ? `Did you say "${candidate}"? Please tell me your answer clearly.`
    : `你是说“${candidate}”吗？再告诉我一次你的答案好吗？`;
};

/** What the voice model is told after check_answer could not take her words as they are. */
export const confirmNext = (subject: Subject, candidate: string, reason: ConfirmReason): string => {
  if (reason === 'ambiguous') return '她说了不止一个答案，请她先选定一个再说，不要判对错也不要说答案。';
  return `先确认她是不是想说“${candidate}”，不要判错也不要说答案。`;
};

const REOPENED = 'Okay, what is your answer?';
const reopen = (subject: Subject): ConfirmStep =>
  ({ kind: 'say', speak: subject === 'english' ? REOPENED : '好的，那你的答案是什么？' });

const ask = (subject: Subject, candidate: string, reason: ConfirmReason): ConfirmStep =>
  ({ kind: 'say', pending: candidate, speak: confirmPrompt(subject, candidate, reason) });

/** Her reply to an open non-letter confirm question: grade, say something, or treat it as any other turn. */
export const confirmStep = (subject: Subject, said: string, pending: Pending): ConfirmStep => {
  const { pendingCandidate: candidate = '', pendingReason: reason } = pending;
  if (AFFIRMATION.test(said)) return reason === 'ambiguous' ? ask(subject, candidate, reason) : { kind: 'grade', answer: candidate };
  return DECLINE.test(said) ? reopen(subject) : { kind: 'pass' };
};
