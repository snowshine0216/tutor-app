// Pinyin helpers for 语文 (D31, D32), pure. 人教版 一年级 rules: 23 声母 (incl. y, w), tone mark placement
// "有 a 不放过，没 a 找 o e，i u 并列标在后", ü loses its dots after j q x y, 16 整体认读音节.
const MARKS: Record<string, string> = { a: 'āáǎà', o: 'ōóǒò', e: 'ēéěè', i: 'īíǐì', u: 'ūúǔù', ü: 'ǖǘǚǜ' };
const UNMARK = new Map(Object.entries(MARKS).flatMap(([v, ms]) => [...ms].map((m, k) => [m, { v, tone: k + 1 }] as const)));
const INITIALS = ['zh', 'ch', 'sh', 'b', 'p', 'm', 'f', 'd', 't', 'n', 'l', 'g', 'k', 'h', 'j', 'q', 'x', 'r', 'z', 'c', 's', 'y', 'w'];
const WHOLE = new Set(['zhi', 'chi', 'shi', 'ri', 'zi', 'ci', 'si', 'yi', 'wu', 'yu', 'ye', 'yue', 'yuan', 'yin', 'yun', 'ying']);
const LETTERS = /^[a-zü]+$/;

const stripTone = (syl: string) => {
  const chars = [...syl].map((c) => UNMARK.get(c));
  const tone = chars.find((x) => x)?.tone ?? 0;
  return { base: [...syl].map((c, k) => chars[k]?.v ?? c).join(''), tone };
};

export const toneMarkPosition = (s: string): number => {
  for (const v of ['a', 'o', 'e']) if (s.includes(v)) return s.indexOf(v);
  for (const pair of ['iu', 'ui']) if (s.includes(pair)) return s.indexOf(pair) + 1;
  return Math.max([...s].findIndex((c) => 'iuü'.includes(c)), 0);
};

export const markTone = (base: string, tone: number): string => {
  if (tone < 1 || tone > 4) return base;
  const at = toneMarkPosition(base);
  const v = base[at];
  return MARKS[v] ? base.slice(0, at) + MARKS[v][tone - 1] + base.slice(at + 1) : base;
};

// One spelling for comparing: NFC, lower case, v / u: → ü, tone numbers → marks, no spaces.
export const normPinyin = (s: string): string =>
  s.normalize('NFC').toLowerCase().trim().replace(/u:/g, 'ü').replace(/v/g, 'ü')
    .replace(/([a-zü]+)([0-5])/g, (_m, b: string, t: string) => markTone(b, Number(t)))
    .replace(/\s+/g, '');

export const samePinyin = (a: string, b: string): boolean => {
  const x = normPinyin(a);
  return x !== '' && x === normPinyin(b);
};

export type PinyinParts = {
  syllable: string; initial: string; final: string; tone: number; markOn: string; whole: boolean; dotsDropped: boolean;
};

export const splitPinyin = (s: string): PinyinParts | null => {
  const syllable = normPinyin(s);
  const { base, tone } = stripTone(syllable);
  if (!base || !LETTERS.test(base)) return null;
  const initial = INITIALS.find((i) => base.startsWith(i) && base.length > i.length) ?? '';
  const written = base.slice(initial.length);
  if (!/[aoeiuü]/.test(written)) return null;
  const dotsDropped = ['j', 'q', 'x', 'y'].includes(initial) && written.startsWith('u');
  const final = dotsDropped ? `ü${written.slice(1)}` : written;
  const markOn = tone ? final[toneMarkPosition(final)] : '';
  return { syllable, initial, final, tone, markOn, whole: WHOLE.has(base), dotsDropped };
};
