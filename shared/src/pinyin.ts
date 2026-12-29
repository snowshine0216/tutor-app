// Pinyin helpers for 语文 (D31, D32), pure. 人教版 一年级 rules: 23 声母 (incl. y, w), tone mark placement
// "有 a 不放过，没 a 找 o e，i u 并列标在后", ü loses its dots after j q x y, 16 整体认读音节.
import { toAscii } from './width';

const MARKS: Record<string, string> = { a: 'āáǎà', o: 'ōóǒò', e: 'ēéěè', i: 'īíǐì', u: 'ūúǔù', ü: 'ǖǘǚǜ' };
const UNMARK = new Map(Object.entries(MARKS).flatMap(([v, ms]) => [...ms].map((m, k) => [m, { v, tone: k + 1 }] as const)));
const INITIALS = ['zh', 'ch', 'sh', 'b', 'p', 'm', 'f', 'd', 't', 'n', 'l', 'g', 'k', 'h', 'j', 'q', 'x', 'r', 'z', 'c', 's', 'y', 'w'];
const WHOLE = new Set(['zhi', 'chi', 'shi', 'ri', 'zi', 'ci', 'si', 'yi', 'wu', 'yu', 'ye', 'yue', 'yuan', 'yin', 'yun', 'ying']);
const LETTERS = /^[a-zü]+$/;
// Every Mandarin syllable without tone (人教版 spelling: ü only after l / n).
const SYLLABLES = new Set(`a ai an ang ao ba bai ban bang bao bei ben beng bi bian biao bie bin bing bo bu ca cai can cang cao ce cen ceng
cha chai chan chang chao che chen cheng chi chong chou chu chua chuai chuan chuang chui chun chuo ci cong cou cu cuan cui cun cuo
da dai dan dang dao de dei den deng di dia dian diao die ding diu dong dou du duan dui dun duo e ei en eng er fa fan fang fei fen
feng fo fou fu ga gai gan gang gao ge gei gen geng gong gou gu gua guai guan guang gui gun guo ha hai han hang hao he hei hen heng
hong hou hu hua huai huan huang hui hun huo ji jia jian jiang jiao jie jin jing jiong jiu ju juan jue jun ka kai kan kang kao ke kei
ken keng kong kou ku kua kuai kuan kuang kui kun kuo la lai lan lang lao le lei leng li lia lian liang liao lie lin ling liu lo long
lou lu luan lun luo lü lüe ma mai man mang mao me mei men meng mi mian miao mie min ming miu mo mou mu na nai nan nang nao ne nei nen
neng ni nian niang niao nie nin ning niu nong nou nu nuan nuo nü nüe o ou pa pai pan pang pao pei pen peng pi pian piao pie pin ping
po pou pu qi qia qian qiang qiao qie qin qing qiong qiu qu quan que qun ran rang rao re ren reng ri rong rou ru rua ruan rui run ruo
sa sai san sang sao se sen seng sha shai shan shang shao she shei shen sheng shi shou shu shua shuai shuan shuang shui shun shuo si
song sou su suan sui sun suo ta tai tan tang tao te teng ti tian tiao tie ting tong tou tu tuan tui tun tuo wa wai wan wang wei wen
weng wo wu xi xia xian xiang xiao xie xin xing xiong xiu xu xuan xue xun ya yan yang yao ye yi yin ying yo yong you yu yuan yue yun
za zai zan zang zao ze zei zen zeng zha zhai zhan zhang zhao zhe zhei zhen zheng zhi zhong zhou zhu zhua zhuai zhuan zhuang zhui
zhun zhuo zi zong zou zu zuan zui zun zuo`.split(/\s+/));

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
  const v = base.charAt(at);
  const marked = MARKS[v]?.[tone - 1];
  return marked ? base.slice(0, at) + marked + base.slice(at + 1) : base;
};

// One spelling for comparing: NFC, lower case, v / u: → ü, tone numbers → marks, no spaces.
export const normPinyin = (s: string): string =>
  toAscii(s).normalize('NFC').toLowerCase().trim().replace(/u:/g, 'ü').replace(/v/g, 'ü')
    .replace(/([a-zü]+)([0-5])/g, (_m, b: string, t: string) => markTone(b, Number(t)))
    .replace(/([jqxy])([üǖǘǚǜ])/g, (_m, i: string, v: string) => i + ({ ü: 'u', ǖ: 'ū', ǘ: 'ú', ǚ: 'ǔ', ǜ: 'ù' } as Record<string, string>)[v]) // typed jv → ju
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
  if (!base || !LETTERS.test(base) || !SYLLABLES.has(base)) return null;
  const initial = INITIALS.find((i) => base.startsWith(i) && base.length > i.length) ?? '';
  const written = base.slice(initial.length);
  if (!/[aoeiuü]/.test(written)) return null;
  const dotsDropped = ['j', 'q', 'x', 'y'].includes(initial) && written.startsWith('u');
  const final = dotsDropped ? `ü${written.slice(1)}` : written;
  const markOn = tone ? final.charAt(toneMarkPosition(final)) : '';
  return { syllable, initial, final, tone, markOn, whole: WHOLE.has(base), dotsDropped };
};

// Split a written word into syllables (longest valid syllable first, backtracking): xuéxiào → xué + xiào.
// Tone marks map one character to one character, so the toneless string has the same positions.
const segment = (base: string, at = 0): number[] | null => {
  if (at === base.length) return [];
  for (let end = Math.min(base.length, at + 6); end > at; end -= 1) {
    if (!SYLLABLES.has(base.slice(at, end))) continue;
    const rest = segment(base, end);
    if (rest) return [end, ...rest];
  }
  return null;
};

const tokenSyllables = (token: string): string[] | null => {
  const word = normPinyin(token);
  const { base } = stripTone(word);
  const ends = LETTERS.test(base) ? segment(base) : null;
  return ends && ends.map((e, k) => word.slice(k ? ends[k - 1] : 0, e));
};

// All syllables of the text, or [] when any part is not pinyin.
export const syllablesOf = (s: string): string[] => {
  const parts = s.trim().split(/\s+/).filter(Boolean).map(tokenSyllables);
  return parts.every((p) => p !== null) ? parts.flat() as string[] : [];
};
