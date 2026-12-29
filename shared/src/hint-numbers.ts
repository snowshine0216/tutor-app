import { CHINESE_NUMBER, chineseIdiom, chineseQuantities } from './hint-before';
import { chineseToNum } from './numerals';

// “One by one” describes a method.
const quantities = (s: string) => chineseQuantities(s).replace(/\bone[\s-]+by[\s-]+one\b/gi, ' in turn ');
const ENGLISH_NUMBERS = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const DIGITS = ENGLISH_NUMBERS.slice(0, 9).join('|');
// A number can span ordinary whitespace or a hyphen, but not the figure space standing in for a mark.
export const MARK_BOUNDARY = '\u2007';
const WORD_JOIN = String.raw`[\s‐‑-]`;
const NUMBER_JOIN = `(?:(?!${MARK_BOUNDARY})${WORD_JOIN})+`;
const ENGLISH_NUMBER = new RegExp(`\\b(?:zero|(?:one|a)${NUMBER_JOIN}hundred|(?:${TENS.join('|')})(?:${NUMBER_JOIN}(?:${DIGITS}))?|${ENGLISH_NUMBERS.join('|')})\\b`, 'gi');
const englishValue = (words: string): number => {
  if (/^zero$/i.test(words)) return 0;
  if (/hundred$/i.test(words)) return 100;
  const [first = '', unit = ''] = words.toLowerCase().split(new RegExp(`${WORD_JOIN}+`));
  const tens = (TENS.indexOf(first) + 2) * 10;
  return TENS.includes(first) ? tens + ENGLISH_NUMBERS.indexOf(unit) + 1 : ENGLISH_NUMBERS.indexOf(first) + 1;
};
const ONE_PRONOUN = /\b(?:the|other|which|this|that|each|any|first|last|next|same)\s+$/i;
const ONE_AMOUNT = /\b(?:only|just|exactly|at\s+(?:least|most)|(?:there|answer|result)\s+(?:is|was)|(?:have|has|need|give|take|add|subtract|remove|leave|count)(?:\s+(?:out|away|back|on))?)\s+$/i;
// A noun or quantity phrase can follow "one". These continuations instead refer to an item ("one is 4", "one of").
const AFTER_ONE = /^\s+(?:(?:is|was)\s+left\b|(?!(?:is|was|has|had|can|could|will|would|should|might|may|must|does|did|of|for|from|to|by|at|that|which|who|in|on|with|than|before|after|and|or)\b)[a-z])/i;
// "One is 4" and "One of the cards" open a sentence about a thing.
const ONE_THING = new RegExp(`^\\s+(?:of\\s+the\\b|(?:is|was|has)\\s+(?:\\d|(?:${ENGLISH_NUMBERS.slice(1).join('|')})\\b))`, 'i');
const namesThing = (before: string, after: string) => /(?:^|[.!?]\s*)$/.test(before) && ONE_THING.test(after);
const surelyOne = (before: string, after: string) => ONE_AMOUNT.test(before) || AFTER_ONE.test(after) || (!before && /^[.!?]*$/.test(after));
// A doubtful "one" counts in a hint and does not count in a question, so doubt never excuses the answer.
const englishNumber = (doubtful: boolean) => (word: string, at: number, text: string) => {
  const n = englishValue(word);
  const before = text.slice(0, at);
  if (n !== 1) return String(n);
  const after = text.slice(at + word.length);
  if (ONE_PRONOUN.test(before) || namesThing(before, after)) return word;
  return doubtful || surelyOne(before, after) ? '1' : word;
};
const chineseNumber = (word: string, at: number, text: string) => {
  const before = text[at - 1] ?? '';
  const after = text.slice(at + word.length);
  if (chineseIdiom(word, after)) return word;
  return `${/\d/.test(before) ? ' ' : ''}${chineseToNum(word)}${/^\d/.test(after) ? ' ' : ''}`;
};
export const numericText = (s: string, inHint = false) => quantities(s)
  .replace(ENGLISH_NUMBER, englishNumber(inHint)).replace(CHINESE_NUMBER, chineseNumber);
