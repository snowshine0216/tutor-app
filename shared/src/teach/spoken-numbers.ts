import { NUMBER_TOKEN, numberWord } from './numbers';
import type { TeachItem, TeachStep } from './types';

const formal = '零壹贰叁肆伍陆柒捌玖拾佰';
const common = '零一二三四五六七八九十百';
export const normalizeNumberNames = (text: string) => text.normalize('NFKC')
  .replace(/[壹贰叁肆伍陆柒捌玖拾佰]/g, (digit) => common[formal.indexOf(digit)]!);

export const numberOccurrences = (text: string) => {
  const line = normalizeNumberNames(text);
  return [...line.matchAll(new RegExp(NUMBER_TOKEN.replace('-?\\d+', '\\d+'), 'gi'))].flatMap((match) => {
    const before = line.slice(0, match.index), after = line.slice(match.index + match[0].length);
    const value = numberWord(match[0]);
    const ordinal = /第\s*$/.test(before) && /^[步句题个声]/.test(after);
    const idiom = value === 1 && (/^[起样边共些般定直下看想试遍比数步次半说读念写点]/.test(after) || /^(?:\s+)?(?:way|of them)\b/.test(after));
    const method = value === 10 && (/[凑破]$/.test(before) && /^(?:法|$)/.test(after) || /^位/.test(after));
    const pronoun = /^one$/i.test(match[0]) && /\b(?:which|this|that|the)\s*$/i.test(before);
    return value === null || ordinal || idiom || method || pronoun ? [] : [{ value, raw: match[0], before, after }];
  });
};

export const spokenNumbers = (text: string): number[] => [
  ...numberOccurrences(text).map(({ value }) => value),
  ...(text.match(/●+/g) ?? []).map((dots) => dots.length),
];

export const stepNumberSources = (step: TeachStep | undefined): string[] =>
  step ? [step.question, step.questionZh ?? '', step.hint, step.hintZh ?? ''] : [];

export const numberGroundingProblems = (line: string, item: TeachItem, sources: readonly string[]): string[] => {
  const allowed = new Set([item.question, ...sources].flatMap(spokenNumbers));
  const foreign = [...new Set(spokenNumbers(line).filter((value) => !allowed.has(value)))];
  return foreign.length ? [`uses new numbers (${foreign.join(', ')}); use only numbers in the question, current step or hint, or her last reply`] : [];
};
