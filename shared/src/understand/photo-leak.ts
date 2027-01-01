// The photo call's own translation may repeat what is printed. It may not give a result, fill the blank or name the answer.
import { hasFalseEquation } from '../teach/math-claims';
import { spokenNumbers } from '../teach/spoken-numbers';
import { bounded, fold, hasChoice, listsChoices, resultEq } from './text-match';
import type { UnderstandItem } from './types';

export const namedAnswer = /(?:答案(?:就|应该)?是|应该选)(?!\s*(?:哪|什么|几|多少|谁|怎))|the answer is/i;
const blank = /_{2,}|□|[（(]\s*[）)]/;

const numbersIn = (text: string) => (/\d/.test(text) ? (text.match(/\d+/g) ?? []).map(Number) : spokenNumbers(text));

const allPrinted = (numbers: readonly number[], printed: readonly number[]) =>
  numbers.every((n) => numbers.filter((x) => x === n).length <= printed.filter((x) => x === n).length);

const givesResult = (text: string, item: UnderstandItem) =>
  (resultEq(text) || hasFalseEquation(text)) && !allPrinted(numbersIn(text), numbersIn(item.sentence));

export const namesAsAnswer = (text: string, item: UnderstandItem) =>
  Boolean(item.answer) && new RegExp(`(?:答案是|应该选|choose|the answer is)\\s*${bounded(item.answer)}`, 'i').test(text);

export const fillsBlank = (text: string, item: UnderstandItem) => {
  if (!item.answer || !blank.test(item.sentence)) return false;
  const clause = item.sentence.split(/[.!?。！？]/).find((part) => blank.test(part)) ?? '';
  return fold(text).toLowerCase().includes(fold(clause.replace(blank, item.answer)).toLowerCase());
};

const wordLike = (answer: string) => answer.length > 1 || /^[a-z\d]$/i.test(answer);

export const picksChoice = (text: string, item: UnderstandItem) =>
  wordLike(item.answer) && item.options.some((option) => option.toLowerCase() === item.answer.toLowerCase())
  && hasChoice(text, item.answer) && !hasChoice(item.sentence, item.answer) && !listsChoices(text, item);

export const photoLeaks = (text: string, item: UnderstandItem): boolean =>
  !text.trim() || givesResult(text, item) || namedAnswer.test(text) || namesAsAnswer(text, item)
  || fillsBlank(text, item) || picksChoice(text, item);
