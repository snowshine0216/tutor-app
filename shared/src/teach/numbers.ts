import { chineseToNum } from '../numerals';

const units = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const zhDigit = '[一二两三四五六七八九]';
const zhTen = `(?:${zhDigit}?十${zhDigit}?)`;
const zhHundred = `${zhDigit}百(?:${zhDigit}十${zhDigit}?|[零〇]${zhDigit})?`;
const zhNumber = new RegExp(`^(?:[零〇俩]|${zhDigit}|${zhTen}|${zhHundred})$`);
const belowHundred = `(?:${tens.join('|')})(?:[ -](?:${units.slice(1, 10).join('|')}))?|(?:${units.join('|')})`;
const hundreds = `(?:a|one|two|three|four|five|six|seven|eight|nine) hundred(?: (?:and )?(?:${belowHundred}))?`;
const enNumber = `${hundreds}|${belowHundred}`;
export const NUMBER_TOKEN = `(?:-?\\d+(?:\\.\\d+)?|[零〇一二两三四五六七八九十百俩]+|\\b(?:${enNumber})\\b)`;

const enValue = (text: string): number | null => {
  const [factor, remainder] = text.split(/ hundred(?: and)? ?/);
  if (remainder !== undefined) {
    const hundreds = factor === 'a' ? 1 : units.indexOf(factor ?? '');
    const rest = remainder === '' ? 0 : enValue(remainder);
    return hundreds >= 1 && hundreds <= 9 && rest !== null && rest < 100 ? hundreds * 100 + rest : null;
  }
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

export const CLASSIFIER = '[个只块颗支根本条张把枚朵份杯双头匹辆件间盒瓶棵片排层串套袋组位名台架艘座对口]';
const countedNoun = '(?:小猫|猫|小狗|狗|小鸟|鸟|手指|苹果|糖果?|铅笔|圆点|积木|人|书|花|青蛙|杯子)';
const enNoun = '(?:birds?|cats?|dogs?|people|persons?|frogs?|pens?|cups?|apples?|dots?|blocks?|fingers?|ones?|pieces?|books?)';
const numberWithUnit = new RegExp(`^(${NUMBER_TOKEN})(?:\\s*(?:${CLASSIFIER}(?:${countedNoun})?)|\\s+${enNoun})?$`, 'i');
const noLeft = /^(?:没有(?:了)?|没了|空了|一个都没有|一个也不剩|none(?: left)?)$/i;

const worksheetQuantity = new RegExp(`^(${NUMBER_TOKEN})\\s*(?:${CLASSIFIER}\\s*([\\p{Script=Han}]{1,8})|\\s+([a-z]{1,20}))$`, 'iu');

const quantityInQuestion = (text: string, question: string): string | undefined => {
  const match = text.match(worksheetQuantity);
  const noun = match?.[2] ?? match?.[3];
  if (!noun || /^(?:不|没)|不见|没有|还是|或者/.test(noun) || new RegExp(NUMBER_TOKEN, 'iu').test(noun)) return undefined;
  const source = question.normalize('NFKC').toLowerCase();
  const named = match?.[3] ? new RegExp(`\\b${noun}\\b`, 'i').test(source) : source.includes(noun);
  return named ? match?.[1] : undefined;
};

const bareQuantity = new RegExp(`^${NUMBER_TOKEN}(?:\\s*${CLASSIFIER})?$`, 'i');

export const numberReply = (text: string, worksheetQuestion = ''): number | null => {
  const raw = text.trim();
  const s = raw.replace(/^(?:还)?有(?=.)|^(?:多|少)(?=\s*(?:\d|[零〇一二两三四五六七八九十百俩]))/, '');
  if (raw !== s && !quantityInQuestion(s, worksheetQuestion) && !numberWord(s) && !bareQuantity.test(s)) return null;
  if (noLeft.test(s)) return 0;
  const match = s.match(numberWithUnit);
  if (!match) return numberWord(quantityInQuestion(s, worksheetQuestion) ?? '');
  const value = numberWord(match[1]!);
  const noun = s.slice(match[1]!.length).trim();
  if (value === 1 && /^(?:people|[a-z]+s)$/.test(noun)) return null;
  return value;
};
