// The confirm step of a 拍照读题 turn: what the tutor asks and what a reply to that question does.
import { assessReadingAnswer, spokenWords, type KeyedReading, type Subject } from '@tutor/shared';
import { letterReply } from './letter-reply';
import { AFFIRMATION, DECLINE } from './reading-action';

export type ConfirmReason = 'ambiguous' | 'negated' | 'uncertain' | 'letter';

type Pending = { pendingCandidate?: string; pendingReason?: ConfirmReason };
type ConfirmStep =
  | { kind: 'grade'; answer: string }
  | { kind: 'say'; speak: string; pending?: string }
  | { kind: 'skip' | 'pass' };

export const confirmReason = (a: { reason: Exclude<ConfirmReason, 'letter'>; letter?: boolean }): ConfirmReason =>
  a.letter ? 'letter' : a.reason;

// The wording never depends on the key, so the question cannot hint at the answer.
const letterPrompt = (subject: Subject, letter: string): string => subject === 'english'
  ? `Do you mean the letter "${letter.toUpperCase()}"?`
  : `你是说字母“${letter.toUpperCase()}”吗？`;

export const confirmPrompt = (subject: Subject, candidate: string, reason: ConfirmReason = 'uncertain'): string => {
  if (reason === 'ambiguous') {
    return subject === 'english'
      ? 'You mentioned more than one answer—which single one do you choose?'
      : '你说了不止一个答案，你最终选哪一个呢？';
  }
  if (reason === 'letter') return letterPrompt(subject, candidate);
  return subject === 'english'
    ? `Did you say "${candidate}"? Please tell me your answer clearly.`
    : `你是说“${candidate}”吗？再告诉我一次你的答案好吗？`;
};

/** What the voice model is told after check_answer could not take her words as they are. */
export const confirmNext = (subject: Subject, candidate: string, reason: ConfirmReason): string => {
  if (reason === 'ambiguous') return '她说了不止一个答案，请她先选定一个再说，不要判对错也不要说答案。';
  const ask = reason === 'letter'
    ? `先确认她是不是想说字母“${candidate.toUpperCase()}”（问：${letterPrompt(subject, candidate)}）`
    : `先确认她是不是想说“${candidate}”`;
  return `${ask}，不要判错也不要说答案。`;
};

const reopen = (subject: Subject): ConfirmStep =>
  ({ kind: 'say', speak: subject === 'english' ? 'Okay, what is your answer?' : '好的，那你的答案是什么？' });

const ask = (subject: Subject, candidate: string, reason: ConfirmReason): ConfirmStep =>
  ({ kind: 'say', pending: candidate, speak: confirmPrompt(subject, candidate, reason) });

const letterStep = (q: KeyedReading, subject: Subject, said: string, pending: string): ConfirmStep => {
  const reply = letterReply(q, said, pending);
  if (reply.kind === 'confirm') return { kind: 'grade', answer: pending };
  if (reply.kind === 'answer') return { kind: 'grade', answer: reply.letter };
  if (reply.kind === 'ask') return ask(subject, reply.letter, 'letter');
  if (reply.kind === 'again') return ask(subject, pending, 'letter');
  return reply.kind === 'reopen' ? reopen(subject) : { kind: reply.kind };
};

/** Her reply to an open confirm question: grade, say something, move on, or treat it as any other turn. */
export const confirmStep = (q: KeyedReading, subject: Subject, said: string, pending: Pending): ConfirmStep => {
  const { pendingCandidate: candidate = '', pendingReason: reason } = pending;
  if (reason === 'letter') return letterStep(q, subject, said, candidate);
  if (AFFIRMATION.test(said)) return reason === 'ambiguous' ? ask(subject, candidate, reason) : { kind: 'grade', answer: candidate };
  return DECLINE.test(said) ? reopen(subject) : { kind: 'pass' };
};

// A tool call may pass on help, a right answer or her bare new letter; nothing else it says is graded.
const toolMayPass = (q: KeyedReading, said: string, reply: ReturnType<typeof letterReply>) => {
  if (reply.kind === 'pass') return !['confirm', 'retry'].includes(assessReadingAnswer(q, said).kind);
  return reply.kind === 'answer' && spokenWords(said) === reply.letter;
};

/** check_answer while the letter question is open: a tool call is not her yes, so it asks again unless it may pass. */
export const heldLetter = (q: KeyedReading, said: string, { pendingCandidate: candidate, pendingReason }: Pending) => {
  if (pendingReason !== 'letter' || !candidate) return undefined;
  const reply = letterReply(q, said, candidate);
  if (toolMayPass(q, said, reply)) return undefined;
  return { kind: 'confirm' as const, candidate: reply.kind === 'ask' ? reply.letter : candidate, reason: 'uncertain' as const, letter: true };
};
