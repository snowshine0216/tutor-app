// D68 (拍照读题): her answer to a question read from a photo, and whether it is right. Pure. Code decides, never a model:
// an option is matched against the printed key, maths against the calculator's answer (set when the photo was read).
import { optionIndex, optionText } from './choice';
import { isHelpQuestion } from './help';
import { answerKeyMatch, normCmp, rightAnswer } from './verify';
import type { Check } from './types';

export type KeyedReading = { options: readonly string[]; answer: string; check?: Check };
export type ReadingVerdict = { answer: string; right: boolean; correct: string };

const textOf = (option: string) => optionText(option).toLowerCase().trim();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const names = (said: string, option: string) => {
  const t = textOf(option);
  if (!t) return false;
  return /[a-z0-9]/.test(t) ? new RegExp(`(^|[^a-z'])${escape(t)}($|[^a-z'])`).test(said) : said.includes(t);
};

// The options a sentence names; one inside another named option ("room" in "dining room") does not count.
const namedOptions = (said: string, options: readonly string[]) => {
  const hits = options.filter((o) => names(said, o));
  return hits.filter((o) => !hits.some((p) => p !== o && textOf(p).includes(textOf(o))));
};

const lone = <T>(xs: readonly T[]): T | null => (xs.length === 1 ? xs[0] ?? null : null);

/** Her answer in what she said: the one option she names, or a lone number or sign for maths; null when there is none
 *  or she is asking for help. */
export const answerIn = (q: KeyedReading, said: string): string | null => {
  if (q.options.length) {
    const k = optionIndex(said, q.options);
    if (k >= 0) return q.options[k] ?? null;
    return isHelpQuestion(said) ? null : lone(namedOptions(said.toLowerCase(), q.options)); // "what does X mean?" asks, D29
  }
  if (q.check?.kind === 'arith') return lone(said.match(/\d+/g) ?? []);
  if (q.check?.kind === 'compare') return normCmp(said);
  return null;
};

/** Right or wrong against the key; null when there is no key or no answer. */
export const judgeReading = (q: KeyedReading, answer: string): ReadingVerdict | null => {
  if (!q.answer.trim() || !answer.trim()) return null;
  if (q.check?.kind === 'arith' || q.check?.kind === 'compare') {
    return { answer: answer.trim(), right: rightAnswer({ answer: q.answer, check: q.check }, answer), correct: q.answer };
  }
  const [mine, key] = [optionIndex(answer, q.options), optionIndex(q.answer, q.options)];
  const correct = key >= 0 ? q.options[key] ?? q.answer : q.answer;
  const picked = q.options[mine];
  if (picked !== undefined) return { answer: picked, right: key >= 0 ? mine === key : answerKeyMatch(picked, q.answer), correct };
  return { answer: answer.trim(), right: answerKeyMatch(answer, correct), correct };
};
