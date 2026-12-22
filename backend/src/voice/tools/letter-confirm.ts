// The confirm step of a 拍照读题 turn: what the tutor asks, and which replies mean yes (F03: a heard letter name).
import { letterNamed, type Subject } from '@tutor/shared';
import { AFFIRMATION } from './reading-action';

export type ConfirmReason = 'ambiguous' | 'negated' | 'uncertain' | 'letter';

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

// "U", "the letter U", "yes, U" or the same name heard again ("you").
const LETTER_REPLY = /^(?:(?:yes|yeah|yep|yup)[,.!，。！\s]+)?(?:(?:the\s+)?letter\s+)?([a-z]+)[.!。！\s]*$/i;

export const confirms = (said: string, candidate: string, reason?: ConfirmReason): boolean => {
  if (AFFIRMATION.test(said)) return true;
  const word = reason === 'letter' ? said.match(LETTER_REPLY)?.[1]?.toLowerCase() : undefined;
  return word !== undefined && (word === candidate || letterNamed(word) === candidate);
};
