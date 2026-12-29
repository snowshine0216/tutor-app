// A printed option is a candidate when the line offers it as the blank, not when it is an ordinary word.
import { phrase } from './answer-leak';
import { sameTeachAnswer } from './child-options';
import type { TeachItem } from './types';

const aux = /^(?:am|is|are|was|were|do|does|can|has|have)$/i;
const determiner = /^(?:a|an|the|his|her|this|these)$/i;

const hitsOf = (text: string, key: string, choices: readonly string[]): number[] => {
  const longer = choices.filter((choice) => !sameTeachAnswer(choice, key) && new RegExp(phrase(key), 'i').test(choice));
  const line = longer.reduce((rest, choice) => rest.replace(new RegExp(phrase(choice), 'ig'), ' '), text);
  return [...line.matchAll(new RegExp(phrase(key), 'ig'))].map((hit) => hit.index ?? 0);
};

const ordinaryHit = (text: string, key: string, at: number): boolean => {
  const before = text.slice(0, at);
  const after = text.slice(at + key.length);
  if (/^["'”’」]?\s*(?:here\b\s*)?[?？。.!！]*\s*$/.test(after)) return false; // the last word fills the blank
  if (at === 0 && aux.test(key) && /^\s+\S/.test(after)) return true;
  if (/\b(?:what|who|which|how|where|why)\s+$/i.test(before)) return true;
  if (aux.test(key) && /^\s+(?:he|she|it|one|a|an|the|[a-z]+[?？]?$)\b/i.test(after)) return true;
  if (aux.test(key) && /\b(?:he|she|it|that|this|who|what)\s+$/i.test(before)) return true;
  if (determiner.test(key) && /^\s+[a-z\u00c0-\u024f]+/i.test(after) && !/^\s+the word\b/i.test(after)) return true;
  return /是一个人|是不是|还是很多人/.test(text) && key === '是';
};

const describedHit = (text: string, key: string, at: number): boolean =>
  /^\s*["'”’」]?\s*(?:是|is\b)/i.test(text.slice(at + key.length));

const framedHit = (text: string, key: string, at: number): boolean => {
  const before = text.slice(0, at);
  const after = text.slice(at + key.length);
  return /(?:用|填|写|选|还是|或者|needs?|use|say|fit|fits|or|maybe|go(?:es)? here)\s*["'“‘「]?\s*$/i.test(before)
    || /^\s*(?:fit|fits|go here|可以吗|吗|the word)/i.test(after);
};

const asCandidate = (text: string, key: string, choices: readonly string[]): boolean =>
  hitsOf(text, key, choices).some((at) => framedHit(text, key, at)
    || (!describedHit(text, key, at) && !ordinaryHit(text, key, at)));

export const candidateOptions = (line: string, item: TeachItem): string[] => {
  const text = line.normalize('NFKC').toLowerCase();
  const choices = item.options ?? [];
  return choices.filter((key) => asCandidate(text, key.toLowerCase(), choices.map((choice) => choice.toLowerCase())));
};
