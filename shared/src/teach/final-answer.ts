import { truthOf } from '../verify';
import { optionMentioned, phrase } from './answer-leak';
import { answerForms, sameTeachAnswer } from './child-options';
import { comparisonClaimTrue, comparisonValues, comparisonWord } from './child-math';
import { normalizeMath } from './math-expression';
import { spokenEquations } from './math-claims';
import { numberReply } from './numbers';
import { numberOccurrences, spokenNumbers } from './spoken-numbers';
import { offersOnlyKey, statesOfferedKey } from './offered-answer';
import { candidateOptions } from './option-candidate';
import type { TeachItem } from './types';

const alternatives = /\s*(?:或(?:者|是)?|还是|\bor\b|、)\s*/i;
const answerLead = /(?:答案(?:是|为)?|结果(?:是|为)?|得数(?:是|为)?|(?:还)?剩(?:下)?|(?:一共|合起来)(?:是|有)?|等于|[=得]|(?:可以)?说|算出|给[^\d，,;；]{1,10}|\b(?:answer(?: is)?|equals?|leaves?|we got|we can say))\s*["'“‘「:\s]*$/i;
const quotes = /["“‘「]([^"”’」]+)["”’」]/g;

const numericResults = (text: string): (number | null)[] => {
  const equations = spokenEquations(text).map((equation) => equation.rhs);
  const clauses = text.split(/[,，;；]/).flatMap((clause) => clause.split(alternatives));
  const quantities = clauses.flatMap((clause) => {
    const bare = numberReply(clause.trim().replace(/^[“‘「"']|[”’」"']$/g, ''));
    if (bare !== null) return [bare];
    return numberOccurrences(clause).flatMap(({ value, before, after }) => {
      const sign = before.match(/(?:负|[-−]|\bminus)\s*$/i)?.[0] ?? '';
      const result = answerLead.test(before.slice(0, before.length - sign.length));
      const alternate = !before.trim() && /^\s*(?:也|都|also\b)/i.test(after);
      if (!result && !alternate) return [];
      if (/^\s*[+*/-]\s*\d/.test(normalizeMath(after, false))) return [null];
      return [sign ? -value : value];
    });
  });
  return [...equations, ...quantities];
};

const withoutLongerOptions = (text: string, key: string, choices: readonly string[]): string => {
  const token = new RegExp(phrase(key), 'i');
  return choices.filter((choice) => !sameTeachAnswer(choice, key) && token.test(choice.normalize('NFKC')))
    .reduce((line, choice) => line.replace(new RegExp(phrase(choice), 'ig'), ' '), text);
};

const statesOption = (text: string, form: string, item: TeachItem, isGiven: boolean): boolean => {
  const token = new RegExp(phrase(form), 'ig');
  if (isGiven) return [...text.matchAll(token)].some((hit) => answerLead.test(text.slice(0, hit.index)));
  const cited = [...text.matchAll(quotes)].some((quote) => sameTeachAnswer(quote[1]!, form));
  return cited || optionMentioned(text, form, item);
};

const statedOptions = (text: string, item: TeachItem, extra: readonly string[]) => {
  const keys = [item.correctAnswer, ...item.acceptedAnswers ?? [], ...item.options ?? [], item.studentAnswer, ...extra];
  const given = item.question.normalize('NFKC').toLowerCase().replace(/\([^)]*\)/g, '');
  return keys.filter((key) => {
    if (!key.trim()) return false;
    const isAnswer = [item.correctAnswer, ...item.options ?? [], ...item.acceptedAnswers ?? []].some((a) => sameTeachAnswer(a, key));
    const distinct = withoutLongerOptions(text, key, keys);
    return answerForms(key).some((form) => statesOption(distinct, form, item, !isAnswer && new RegExp(phrase(form), 'i').test(given)));
  });
};

const comparisonResults = (text: string, item: TeachItem, key: string): string[] => {
  const cited = [...text.matchAll(quotes)].map((m) => m[1]!);
  const picks = [...cited, ...text.replace(/^(?:填|用|可以说|答案是)\s*/, '').split(alternatives)]
    .map((part) => comparisonWord(part.trim())).filter((sign) => sign !== null);
  if (picks.length) return picks;
  const given = comparisonValues(item.question);
  return given && comparisonClaimTrue(text, ...given) === true ? [key] : [];
};

export const statesOnlyWorksheetKey = (text: string, item: TeachItem, extra: readonly string[] = []): boolean => {
  const line = text.normalize('NFKC').toLowerCase().trim().replace(/[。.!！]+$/, '');
  if (!offersOnlyKey(line, item)) return false;
  const math = item.kind === 'math_zh' || item.kind === 'math_en';
  const key = truthOf(item.check) ?? (math ? numberReply(item.correctAnswer) ?? comparisonWord(item.correctAnswer) : null);
  if (typeof key === 'number') {
    if (spokenNumbers(line).at(-1) !== key) return false; // whatever the wording, the line ends on the answer
    const results = numericResults(line);
    return (results.length > 0 && results.every((result) => result === key))
      || (results.every((result) => result === key) && statesOfferedKey(line, item));
  }
  const answers = key ? comparisonResults(line, item, key) : statedOptions(line, item, extra);
  const accepted = key ? [key] : [item.correctAnswer, ...item.acceptedAnswers ?? []];
  const remainder = accepted.reduce((rest, answer) => rest.replace(new RegExp(phrase(answer), 'ig'), ''), line);
  return (key !== null || !alternatives.test(remainder)) &&
    answers.length > 0 && answers.every((answer) => accepted.some((a) => sameTeachAnswer(answer, a)));
};

const confirmation = /(?:\bright|\bcorrect|对吗|对不对|是吧|是不是)[?？]\s*$/i;
export const assertsOnePrintedOption = (line: string, item: TeachItem): boolean => {
  const text = line.normalize('NFKC').toLowerCase().trim();
  if (!item.options?.length) return false;
  const named = item.options.filter((key) => new RegExp(phrase(key), 'i').test(withoutLongerOptions(text, key, item.options!)));
  if (named.length < 2 && candidateOptions(text, item).length === 1) return true;
  const options = item.options;
  const hasOption = (part: string, key: string) => new RegExp(phrase(key), 'i').test(withoutLongerOptions(part, key, options));
  const statements = text.split(/(?<=[。.!！？?])/).filter((part) => !/[?？]\s*$/.test(part) || confirmation.test(part));
  return statements.some((part) => options.filter((key) => hasOption(part, key)).length === 1);
};
