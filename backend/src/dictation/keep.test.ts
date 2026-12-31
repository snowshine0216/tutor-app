import { describe, expect, it } from 'vitest';
import { expectLinearGrowth } from '../../../shared/src/test-growth';
import { keepCorrection } from './keep';
import { protectedToken } from './keep-numbers';

const mulberry32 = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    const t = Math.imul(state ^ (state >>> 15), 1 | state);
    const u = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((u ^ (u >>> 14)) >>> 0) / 4294967296;
  };
};

const PUNCT = [' ', '　', '，', '。', '！', '？', '、', '；', '：', ',', '.', '!', '?', '—', '…', '（', '）'];
const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '零', '一', '二', '两', '三', '四', '五', '六', '七', '八', '九', '十', '百', '千'];

const sprinklePunctuation = (text: string, rng: () => number): string =>
  (text.match(/\d+|[a-z]+|[^\s]/gi) ?? []).map((token, i, tokens) => {
    const withinNumber = protectedToken(tokens, i) && protectedToken(tokens, i + 1);
    const punctuation = rng() < 0.7 ? PUNCT[Math.floor(rng() * PUNCT.length)] : '';
    // Whitespace keeps neighboring words and numeric punctuation from joining a token,
    // except between Chinese numerals where a space splits the number group.
    const joinedChinese = withinNumber && !/^[0-9a-z]+$/i.test(token) && !/^[0-9a-z]+$/i.test(tokens[i + 1]);
    return joinedChinese ? token : `${token} ${withinNumber ? '' : punctuation}`;
  }).join('');

const replaceOneNumber = (text: string, rng: () => number): string => {
  const chars = Array.from(text);
  const indexes = chars.flatMap((ch, i) => (DIGITS.includes(ch) ? [i] : []));
  const pick = indexes[Math.floor(rng() * indexes.length)];
  const others = DIGITS.filter((d) => d !== chars[pick]);
  const next = others[Math.floor(rng() * others.length)];
  return chars.map((ch, i) => (i === pick ? next : ch)).join('');
};

const KEPT = [
  ['homophone city park', '今天去公圆玩', '今天去公园玩'],
  ['homophone squirrel', '小送鼠在吃果子', '小松鼠在吃果子'],
  ['homophone particle', '它再吃苹果', '它在吃苹果'],
  ['punctuation only', '你好，', '你好。'],
  ['spaces and punctuation', '今天 真开心', '今天，真开心！'],
  ['unchanged', '我喜欢画画', '我喜欢画画'],
  ['English preserved', 'I like reading story book', 'I like reading storybook!', false],
  ['short homophone with 2 edits', '公圆里', '公园里'],
  ['repeated 3-character fragment removed', '我还要画还要画画十二页', '我还要画画十二页'],
  ['repeated single character removed', '我想要去去去去公园玩', '我想要去公园玩'],
  ['overlapping 6-character repeat removed', '天他天他跑鸟花他天他跑鸟花写黄', '天他天他跑鸟花写黄'],
  ['天天 unchanged', '我天天都很开心', '我天天都很开心'],
  ['妈妈 unchanged', '妈妈陪我写作业', '妈妈陪我写作业'],
] as const;

const REFUSED = [
  ['Chinese number changed', '我买了二十三颗糖果', '我买了二十二颗糖果'],
  ['Arabic number changed', '我有23支彩色铅笔', '我有32支彩色铅笔'],
  ['number added', '我吃了苹果真好吃', '我吃了2个苹果真好吃'],
  ['number dropped', '我昨天写了3页作业', '我昨天写了页作业'],
  ['repeated fragment with number removed', '我有3个3个苹果', '我有3个苹果'],
  ['sentence added', '今天去了学校', '今天去了学校，而且还见到了老师和很多好朋友。'],
  ['sentence dropped', '今天去了学校，还和小朋友一起玩了跳绳', '今天去了学校'],
  ['added repeat of sentence longer than 6 chars', '我今天去公园玩了', '我今天去公园玩了，我今天去公园玩了'],
  ['rewritten text', '小猫在阳台上面晒太阳睡觉', '猫咪很喜欢午后温暖的阳光'],
  ['empty corrected text', '今天天气不错', ''],
  ['punctuation-only corrected text', '今天天气不错', ' 。，！ '],
  ['large edit fraction', '红花蓝花黄花紫花白花', '黑猫白狗黄鸭灰兔褐马'],
] as const;

const FRAG_CHARS = Array.from('我你他她今天明天下雨太阳花草树叶猫狗鱼鸟画写看跑跳玩红蓝黄绿白黑笑走');

const randomFragment = (rng: () => number): string => {
  const len = 1 + Math.floor(rng() * 6);
  return Array.from({ length: len }, () => FRAG_CHARS[Math.floor(rng() * FRAG_CHARS.length)]).join('');
};

const PUNCT_SAMPLES = [
  '今天下午我和妈妈去公园玩了很久',
  '我有23颗星星和二十二个贴纸',
  'English words stay English 100 times',
  '小送鼠在树上跳来跳去',
];

const NUMBER_SAMPLES = [
  '今天做了15道口算题',
  '我买了二十三个贴纸',
  '一二三四五六七八九十',
  '爸爸买了2袋牛奶和两箱苹果',
  '这一页一共有120个字和千纸鹤',
];

describe('keepCorrection (V4)', () => {
  it.each(KEPT)('keeps %s: %s -> %s', (_label, heard, corrected, kept: boolean = true) => {
    expect(keepCorrection(heard, corrected)).toBe(kept);
  });

  it.each(REFUSED)('refuses %s: %s -> %s', (_label, heard, corrected) => {
    expect(keepCorrection(heard, corrected)).toBe(false);
  });

  it('seeded random: random punctuation and spaces are always kept', () => {
    const rng = mulberry32(16001);
    for (let i = 0; i < 60; i += 1) {
      const base = PUNCT_SAMPLES[i % PUNCT_SAMPLES.length];
      const formatted = sprinklePunctuation(base, rng);
      expect(keepCorrection(base, formatted)).toBe(true);
      expect(keepCorrection(formatted, base)).toBe(true);
    }
  });

  it('seeded random: any changed number is always refused', () => {
    const rng = mulberry32(16002);
    for (let i = 0; i < 60; i += 1) {
      const base = NUMBER_SAMPLES[i % NUMBER_SAMPLES.length];
      expect(keepCorrection(base, replaceOneNumber(base, rng))).toBe(false);
    }
  });

  it('seeded random: doubling a random 1 to 6 character fragment without digits is always kept when removed', () => {
    const rng = mulberry32(16003);
    for (let i = 0; i < 60; i += 1) {
      const prefix = randomFragment(rng);
      const frag = randomFragment(rng);
      const suffix = randomFragment(rng);
      expect(keepCorrection(prefix + frag + frag + suffix, prefix + frag + suffix)).toBe(true);
    }
  });

  it('finishes well under a second on a 1000-character text of one repeated character', () => {
    const longText = '画'.repeat(1000);
    expect(keepCorrection(longText, longText)).toBe(true);
    expect(keepCorrection(longText, '画')).toBe(false);
    expect(keepCorrection(`${'画'.repeat(999)}玩`, `${'画'.repeat(999)}玩`)).toBe(true);
    expectLinearGrowth((n) => {
      const s = '画'.repeat(n);
      keepCorrection(s, s);
      keepCorrection(`${'画'.repeat(n - 1)}玩`, `${'画'.repeat(n - 1)}玩`);
    }, { start: 100, maxN: 1000, maxRatio: 25, reason: 'correctionHunks builds an (|heard|+1) x (|corrected|+1) DP grid (quadratic by design)', label: 'keepCorrection repeat' });
  });
});
