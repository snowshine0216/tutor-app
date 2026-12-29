// A demonstration or recap offers an answer when a fill/choose verb names a number or option.
import { phrase } from './answer-leak';
import { sameTeachAnswer } from './child-options';
import { numberOccurrences, spokenNumbers } from './spoken-numbers';
import { candidateOptions } from './option-candidate';
import type { TeachItem, TeachStep } from './types';

const deny = /(?:不要|不能|不可|别|不是|不用|不|\b(?:not|don't|dont|do not|never|cannot|can't)\b)[^。.!！？?]{0,10}$/i;
const numberOffer = /(?:[填写选](?:上|下|成|入|个)?|也可以是|或者|或是|或|答案(?:为什么|怎么)?(?:是|为)|算出|choose|chose|pick|write|fill(?: in)?)\s*["'“‘「]?\s*$/i;
const optionOffer = /(?:填|写|选|用|也可以是|或者|或是|或|答案是|答案为|算出|choose|chose|pick|write|fill(?: in)?|use|say)\s*["'“‘「]?\s*$/i;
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
    `(?:不要|不能|不可|别|不是|不用|不|\\b(?:not|don't|dont|do not|never|cannot|can't)\\b)\\s*(?:用|填|写|选|use|choose|pick|write|say)?\\s*["'“‘「]?\\s*${phrase(key)}`,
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

// A recap asks about her way. Its numbers come from the worksheet or the lesson, and what it calls the final result is the key.
const finalResult = /(?:最后(?!一步)|答案|结果|finally|in the end|\banswer)[^\d。.!！？?，,]{0,8}$/i;
const fills = /(?:[填写选](?:上|下|成|入|的?是)?|\b(?:choose|chose|pick|write|fill(?: in)?))\s*["'“‘「]?\s*$/i;
const wrongResult = (question: string, item: TeachItem, way: readonly number[]): boolean => {
  const known = [...spokenNumbers(item.question), ...way];
  return numberOccurrences(question).some(({ value, before }) => !sameTeachAnswer(String(value), item.correctAnswer)
    && (!known.includes(value) || finalResult.test(before) || fills.test(before)));
};

const wrongCandidate = (question: string, item: TeachItem): boolean => {
  const named = candidateOptions(question, item);
  return named.length === 1 && !keyForms(item).some((key) => sameTeachAnswer(named[0]!, key));
};

export const recapStatesWrongAnswer = (question: string, item: TeachItem, way: readonly number[] = []): boolean => {
  const line = question.normalize('NFKC');
  const math = item.kind === 'math_zh' || item.kind === 'math_en';
  return deniesWorksheetKey(line, item) || (math ? wrongResult(line, item, way) : !offersOnlyKey(line, item) || wrongCandidate(line, item));
};

/** The numbers the plan itself works with: they may come back in the recap. */
export const wayNumbers = (steps: readonly TeachStep[]): number[] => steps.flatMap(({ question, together, check }) =>
  [question, together, ...(check.kind === 'calc' ? [check.expr, String(check.expected)] : [])].flatMap(spokenNumbers));
