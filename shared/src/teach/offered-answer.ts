// A demonstration or recap offers an answer when a fill/choose verb names a number or option.
import { phrase } from './answer-leak';
import { sameTeachAnswer } from './child-options';
import { numberOccurrences, spokenNumbers } from './spoken-numbers';
import type { TeachItem } from './types';

const deny = /(?:不要|不能|不可|别|不是|不用|不|\b(?:not|don't|dont|do not|never|cannot|can't)\b)[^。.!！？?]{0,10}$/i;
const numberOffer = /(?:填|写|选|也可以是|或者|或是|或|答案是|答案为|算出|choose|chose|pick|write|fill(?: in)?)\s*["'“‘「]?\s*$/i;
const optionOffer = /(?:填|写|选|用|也可以是|或者|或是|或|答案是|答案为|算出|choose|chose|pick|write|fill(?: in)?|use)\s*["'“‘「]?\s*$/i;
const also = /^\s*(?:也可以|也行|也可)/;

type Offered = { value: string; denied: boolean };

const offeredNumber = (text: string): Offered[] =>
  numberOccurrences(text).flatMap(({ value, before, after }) => {
    if (!numberOffer.test(before) && !also.test(after) && !/也可以是\s*$/.test(before)) return [];
    return [{ value: String(value), denied: deny.test(before.replace(numberOffer, '')) || deny.test(before) }];
  });

const offeredOption = (text: string, option: string): Offered[] => {
  const token = new RegExp(phrase(option), 'ig');
  return [...text.matchAll(token)].flatMap((hit) => {
    const before = text.slice(0, hit.index);
    if (!optionOffer.test(before) && !/["'“‘「]\s*$/.test(before)) return [];
    return [{ value: option, denied: deny.test(before) }];
  });
};

const offeredAnswers = (text: string, item: TeachItem): Offered[] => {
  const line = text.normalize('NFKC');
  const options = [item.correctAnswer, ...item.acceptedAnswers ?? [], ...item.options ?? []];
  return [...offeredNumber(line), ...options.flatMap((option) => offeredOption(line, option))];
};

const keyForms = (item: TeachItem): string[] =>
  [item.correctAnswer, ...item.acceptedAnswers ?? []].filter((key) => key.trim());

const deniesWorksheetKey = (text: string, item: TeachItem): boolean => {
  const line = text.normalize('NFKC');
  return keyForms(item).some((key) => new RegExp(
    `(?:不要|不能|不可|别|不是|不用|不|\\b(?:not|don't|dont|do not|never|cannot|can't)\\b)\\s*(?:用|填|写|选|use|choose|pick|write)?\\s*["'“‘「]?\\s*${phrase(key)}`,
    'i').test(line));
};

export const statesOfferedKey = (text: string, item: TeachItem): boolean =>
  offeredAnswers(text, item).some((row) => !row.denied && keyForms(item).some((key) => sameTeachAnswer(row.value, key)));

export const offersOnlyKey = (text: string, item: TeachItem): boolean => {
  if (deniesWorksheetKey(text, item)) return false;
  const offered = offeredAnswers(text, item);
  return offered.every((row) => row.denied || sameTeachAnswer(row.value, item.correctAnswer)
    || (item.acceptedAnswers ?? []).some((key) => sameTeachAnswer(row.value, key)));
};

const usedNumber = (text: string): Offered[] =>
  numberOccurrences(text).flatMap(({ value, before }) =>
    /(?:用|use)\s*["'“‘「]?\s*$/i.test(before) ? [{ value: String(value), denied: deny.test(before) }] : []);

export const recapStatesWrongAnswer = (question: string, item: TeachItem): boolean => {
  if (!offersOnlyKey(question, item)) return true;
  const sheet = spokenNumbers(item.question);
  return usedNumber(question.normalize('NFKC')).some((row) =>
    !row.denied && !sameTeachAnswer(row.value, item.correctAnswer) && !sheet.includes(Number(row.value)));
};
