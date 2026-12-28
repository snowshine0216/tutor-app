const UNITS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const SCALES = 'hundred thousand million billion trillion'.split(' ');
const FRACTIONS = ['dozen', 'half', 'quarter'];
const IRREGULAR_ORDINALS: Record<string, string> = {
  one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth',
};
const ordinals = [
  ...UNITS.slice(1).map((word) => IRREGULAR_ORDINALS[word] ?? word + 'th'),
  ...TENS.map((word) => word.slice(0, -1) + 'ieth'),
  ...SCALES.slice(0, 3).map((word) => word + 'th'),
];
const plural = (word: string) => {
  if (word === 'half') return 'halves';
  if (word === 'six') return 'sixes';
  return word.endsWith('y') ? word.slice(0, -1) + 'ies' : word + 's';
};
const countable = [...UNITS, ...TENS, ...SCALES, ...FRACTIONS, ...ordinals];
const ENGLISH_NUMBERS = new Set([...countable, ...countable.map(plural), 'once', 'twice', 'thrice']);

export const isNumeral = (token: string | undefined): boolean =>
  token !== undefined && (/\d|^[零〇一二两俩三仨四五六七八九十百千万亿半几廿卅壹贰叁肆伍陆柒捌玖拾佰仟]$/u.test(token) || ENGLISH_NUMBERS.has(token));

const NUMBER_WORD_MARKS = new Set(['point', 'minus', 'plus', 'times', 'divided', 'negative', 'positive']);

export const protectedToken = (tokens: readonly string[], at: number): boolean => {
  const token = tokens[at];
  if (isNumeral(token) || /^[+×÷=\-]$/u.test(token)) return true;
  if (/^[负正]$/u.test(token)) return isNumeral(tokens[at + 1]);
  if (/^[上下]$/u.test(token)) return tokens[at - 1] === '零';
  const adjacent = isNumeral(tokens[at - 1]) || isNumeral(tokens[at + 1]);
  if (/^(?:[点分%‰°¥$€£*\/<>]|°c)$/u.test(token) || NUMBER_WORD_MARKS.has(token)) return adjacent;
  return /^[加减乘除]$/u.test(token) && (adjacent || isNumeral(tokens[at - 2]) || isNumeral(tokens[at + 2]));
};

export const numberGroups = (tokens: readonly string[], breaks: ReadonlySet<number>): string[][] => {
  const groups: string[][] = [];
  let group: string[] | undefined;
  tokens.forEach((token, at) => {
    if (!protectedToken(tokens, at)) { group = undefined; return; }
    if (!group || breaks.has(at)) {
      group = [];
      groups[groups.length] = group;
    }
    group[group.length] = token;
  });
  return groups;
};
