// A printed option is a candidate when the line offers it as the blank, not when it is an ordinary word.
import { phrase } from './answer-leak';
import { hasChinese } from '../practice-diversity';
import { sameTeachAnswer } from './child-options';
import type { TeachItem } from './types';

// Small words that sentences need anyway: “How many people are there?” does not offer “are”.
const grammar = /^(?:am|is|are|was|were|do|does|did|can|has|have|a|an|the|his|her|this|that|these|those|my|your|i|he|she|it)$/i;

const hitsOf = (text: string, key: string, choices: readonly string[]): number[] => {
  const longer = choices.filter((choice) => !sameTeachAnswer(choice, key) && new RegExp(phrase(key), 'i').test(choice));
  const line = longer.reduce((rest, choice) => rest.replace(new RegExp(phrase(choice), 'ig'), ' '), text);
  return [...line.matchAll(new RegExp(phrase(key), 'ig'))].map((hit) => hit.index ?? 0);
};

const verb = /^(?:am|is|are|was|were|do|does|did|has|have)$/i;
const lastWord = /^["'”’」]?\s*(?:here\b\s*)?[?？。.!！]*\s*$/;
const ordinaryHit = (text: string, key: string, at: number): boolean =>
  (grammar.test(key) && !hasChinese(text) && !lastWord.test(text.slice(at + key.length)))
  || (key === '是' && /是一个人|是不是|还是很多人/.test(text));

const describedHit = (text: string, key: string, at: number): boolean =>
  /^\s*["'”’」]?\s*(?:是|is\b)/i.test(text.slice(at + key.length));

const framedHit = (text: string, key: string, at: number): boolean => {
  const before = text.slice(0, at);
  const after = text.slice(at + key.length);
  return /(?:用|填|写|选|还是|或者|needs?|use|say|fit|fits|or|maybe|about|try)\s*["'“‘「]?\s*$/i.test(before)
    || (verb.test(key) && /\b(?:would|could|should|does|can|will)\s*["'“‘「]?\s*$/i.test(before)) // two verbs in a row: “Would is work?”
    || /^\s*(?:fit|fits|go here|work|可以吗|吗|the word)/i.test(after);
};

const asCandidate = (text: string, key: string, choices: readonly string[]): boolean =>
  hitsOf(text, key, choices).some((at) => framedHit(text, key, at)
    || (!describedHit(text, key, at) && !ordinaryHit(text, key, at)));

export const candidateOptions = (line: string, item: TeachItem): string[] => {
  const text = line.normalize('NFKC').toLowerCase();
  const choices = item.options ?? [];
  return choices.filter((key) => asCandidate(text, key.toLowerCase(), choices.map((choice) => choice.toLowerCase())));
};
