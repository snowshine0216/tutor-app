import { chineseToNum } from '../numerals';

const units = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const zhDigit = '[一二两三四五六七八九]';
const zhTen = `(?:${zhDigit}?十${zhDigit}?)`;
const zhHundred = `${zhDigit}百(?:${zhDigit}十${zhDigit}?|[零〇]${zhDigit})?`;
const zhNumber = new RegExp(`^(?:[零〇俩]|${zhDigit}|${zhTen}|${zhHundred})$`);
const enNumber = `(?:${tens.join('|')})(?:[ -](?:${units.slice(1, 10).join('|')}))?|(?:${units.join('|')})`;
export const NUMBER_TOKEN = `(?:-?\\d+(?:\\.\\d+)?|[零〇一二两三四五六七八九十百俩]+|\\b(?:${enNumber})\\b)`;

const enValue = (text: string): number | null => {
  const simple = units.indexOf(text);
  if (simple >= 0) return simple;
  const [decade, unit = 'zero'] = text.split(/[ -]/);
  const i = tens.indexOf(decade ?? ''), j = units.indexOf(unit);
  return i >= 0 && j >= 0 && j < 10 ? (i + 2) * 10 + j : null;
};

export const numberWord = (text: string): number | null => {
  const s = text.trim().toLowerCase();
  if (/^-?\d+(?:\.\d+)?$/.test(s)) return Number.isFinite(Number(s)) ? Number(s) : null;
  if (zhNumber.test(s)) return s === '俩' ? 2 : chineseToNum(s);
  return enValue(s);
};

const classifier = '(?:个|只|块|颗|支|根|本|条|张|把|枚|朵|份|杯|双)';
const countedNoun = '(?:小猫|猫|小狗|狗|小鸟|鸟|手指|苹果|糖果?|铅笔|圆点|积木|人|书|花|青蛙|杯子)';
const enNoun = '(?:birds?|cats?|dogs?|people|persons?|frogs?|pens?|cups?|apples?|dots?|blocks?|fingers?|ones?|pieces?|books?)';
const numberWithUnit = new RegExp(`^(${NUMBER_TOKEN})(?:\\s*(?:${classifier}(?:${countedNoun})?|声)|\\s+${enNoun})?$`, 'i');
const noLeft = /^(?:没有了|没了|空了|一个都没有|一个也不剩|none(?: left)?)$/i;

export const numberReply = (text: string): number | null => {
  const s = text.trim();
  if (noLeft.test(s)) return 0;
  const match = s.match(numberWithUnit);
  if (!match) return null;
  const value = numberWord(match[1]!);
  const noun = s.slice(match[1]!.length).trim();
  if (value === 1 && /^(?:people|[a-z]+s)$/.test(noun)) return null;
  return value;
};
