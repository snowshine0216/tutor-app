// A question the tutor already asked is left out of its next reply: what she hears is the answer to what she just said.
import type { UnderstandMessage } from '@tutor/shared';

const SAY_AGAIN = /再说|再讲|再问|重复|没听清|没听见|\bagain\b|\brepeat\b/i;
const sentencesOf = (text: string): string[] => text.split(/(?<=[。.!！?？\n])/);
const bare = (text: string): string => text.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, '');
// The asking part is what comes after the last comma: a new lead-in does not make it a new question.
const askOf = (sentence: string): string => {
  const last = bare(sentence.split(/[，,]/).at(-1) ?? '');
  return last.length >= 6 ? last : bare(sentence);
};
const isQuestion = (sentence: string): boolean => /[?？]\s*$/.test(sentence);
const questionsOf = (text: string): string[] => sentencesOf(text).filter(isQuestion).map(askOf).filter(Boolean);

export const withoutRepeatedQuestions = (text: string, history: readonly UnderstandMessage[], herMessage: string): string => {
  if (SAY_AGAIN.test(herMessage)) return text;
  const asked = new Set(history.filter((m) => m.role === 'tutor').flatMap((m) => questionsOf(m.text)));
  const kept = sentencesOf(text).filter((s) => !(isQuestion(s) && asked.has(askOf(s)))).join('').trim();
  return bare(kept) ? kept : text;
};
