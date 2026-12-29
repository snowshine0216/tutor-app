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
const ENGLISH_LENGTHS = [...new Set([...ENGLISH_NUMBERS].map((word) => word.length))];
const CHINESE_NUMERALS = /^[零〇一二两兩俩三仨四五六七八九十百千万萬亿億半几廿卅幺壹贰貳叁參叄肆伍陆陸柒捌玖拾佰仟]$/u;
const ROMAN_NUMERAL = /^(?=[IVXLCDM]{2,}$)M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/;
const NUMBER_WORD_MARKS = new Set(['point', 'minus', 'plus', 'times', 'divided', 'negative', 'positive']);

const isEnglishNumber = (word: string): boolean => {
  const base = word.endsWith("'s") ? word.slice(0, -2) : word;
  if (ENGLISH_NUMBERS.has(base)) return true;
  if (base.length < 6) return false;
  const ok = Array.from({ length: base.length + 1 }, (_, i) => i === 0);
  for (let end = 1; end <= base.length; end += 1) {
    ok[end] = ENGLISH_LENGTHS.some((size) => end >= size && ok[end - size] && ENGLISH_NUMBERS.has(base.slice(end - size, end)));
  }
  return ok[base.length];
};

export const normalizeForNumbers = (text: string): string =>
  Array.from(text, (ch) => {
    const folded = ch.normalize('NFKC');
    return /[０-９]/u.test(ch) || !/\d/.test(folded) ? folded : ch;
  }).join('').replace(/[‘’]/g, "'");

export const isChineseNumeral = (token: string | undefined): boolean =>
  token !== undefined && CHINESE_NUMERALS.test(token);

const isNumeral = (raw: string | undefined): boolean => {
  if (raw === undefined) return false;
  return /\d/.test(raw.normalize('NFKC'))
    || isChineseNumeral(raw)
    || ROMAN_NUMERAL.test(raw)
    || isEnglishNumber(raw.toLowerCase());
};

const isCircleZero = (tokens: readonly string[], at: number, base: readonly boolean[]): boolean => {
  if (tokens[at] !== '○') return false;
  let start = at;
  while (start > 0 && tokens[start - 1] === '○') start -= 1;
  let end = at + 1;
  while (end < tokens.length && tokens[end] === '○') end += 1;
  return Boolean(base[start - 1] || base[end]);
};

export const markNumerals = (rawTokens: readonly string[]): boolean[] => {
  const base = rawTokens.map(isNumeral);
  return rawTokens.map((_, at) => base[at] || isCircleZero(rawTokens, at, base));
};

export const protectedToken = (tokens: readonly string[], at: number, numerals?: readonly boolean[]): boolean => {
  const token = tokens[at];
  const isNum = (i: number) => (numerals ? Boolean(numerals[i]) : isNumeral(tokens[i]));
  if (isNum(at) || /^[+×÷=\-]$/u.test(token)) return true;
  if (/^[负正]$/u.test(token)) return isNum(at + 1);
  if (/^[上下]$/u.test(token)) return tokens[at - 1] === '零';
  const adjacent = isNum(at - 1) || isNum(at + 1);
  if (/^(?:[点分%‰°¥$€£*\/<>]|°c)$/u.test(token) || NUMBER_WORD_MARKS.has(token)) return adjacent;
  return /^[加减乘除]$/u.test(token) && (adjacent || isNum(at - 2) || isNum(at + 2));
};

export const numberGroups = (tokens: readonly string[], breaks: ReadonlySet<number>, numerals?: readonly boolean[]): string[][] => {
  const groups: string[][] = [];
  let group: string[] | undefined;
  tokens.forEach((token, at) => {
    if (!protectedToken(tokens, at, numerals)) { group = undefined; return; }
    if (!group || breaks.has(at)) {
      group = [];
      groups[groups.length] = group;
    }
    group[group.length] = token;
  });
  return groups;
};
