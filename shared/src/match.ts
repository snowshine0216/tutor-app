// 连线 rows (R41, R66): the key is a right-column letter (a–z) or, when the column has no letters (语文 背一背，连一连),
// the option's text. Re-checked by code after a grown-up corrects an endpoint. Pure.
import type { GradedItem } from './types';
import { toAscii } from './width';

/** What a row shows when its line's endpoint could not be read. */
export const UNCLEAR_LINE = '连线看不清';
const LETTER = /^[a-z]$/;
const flat = (s: string) => toAscii(s).replace(/[.!?。！？,，、\s]/g, ''); // both sides are lower case already

const unclear = (answer: string, expected: string): boolean => {
  if (!expected || answer === UNCLEAR_LINE) return true;
  if (LETTER.test(expected)) return answer !== '' && !LETTER.test(answer);
  return /[,，]/.test(answer); // two endpoints for one row
};

export const verifyMatch = (it: GradedItem): GradedItem => {
  if (it.check?.kind !== 'match') return it;
  const answer = toAscii(it.student_answer).trim().toLowerCase();
  const expected = toAscii(it.check.expected).trim().toLowerCase();
  if (unclear(answer, expected)) return { ...it, suspect: true };
  if (!answer) return { ...it, is_correct: false, error_type: 'blank', correct_answer: it.check.expected.trim() };
  const ok = LETTER.test(expected) ? answer === expected : flat(answer) === flat(expected);
  return { ...it, suspect: false, verified: true, is_correct: ok, correct_answer: it.check.expected.trim(), error_type: ok ? '' : 'reading' };
};
