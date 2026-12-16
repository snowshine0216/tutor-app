// D59 (R70): a number inside English text is spoken in English ("8 cards" → "eight cards"); the Chinese-default voice says
// a bare digit as 八. Pure; applied where text reaches the voice model. Chinese text and bare sums are left as printed.
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

export const numberWord = (n: number): string => {
  if (n === 100) return 'one hundred';
  if (n < 20) return ONES[n] ?? String(n);
  const ones = n % 10;
  return `${TENS[Math.floor(n / 10)]}${ones ? `-${ONES[ones]}` : ''}`;
};

const CJK = /[　-〿㐀-鿿＀-￯]/;
const WORD = /[A-Za-z]{2,}/;
// A stand-alone whole number: not part of a time (7:30), decimal (2.5), fraction (1/2), dash form (8-3) or word (8cm, 1st).
const NUMBER = /(?<![\d:./-])\b(\d{1,3})\b(?![:/-]|[.,]\d)/g;

export const spokenBlanks = (text: string) =>
  WORD.test(text) ? text.replace(/_{2,}|□+|\[填空\]/g, 'blank') : text;

export const spokenNumbers = (text: string): string => {
  if (CJK.test(text) || !WORD.test(text)) return text;
  return spokenBlanks(text).replace(NUMBER, (m, d: string) => (Number(d) <= 100 ? numberWord(Number(d)) : m));
};

export const spokenDeep = <T>(v: T): T => {
  if (typeof v === 'string') return spokenNumbers(v) as T;
  if (Array.isArray(v)) return v.map(spokenDeep) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, spokenDeep(x)])) as T;
  return v;
};
