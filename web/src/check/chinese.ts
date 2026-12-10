// 语文 helpers for the Check page (D32), pure: which characters 怎么写 can show, and how 怎么拼 explains a syllable.
import { splitPinyin, type PinyinParts } from '@tutor/shared';

const TONE = ['轻声', '第一声', '第二声', '第三声', '第四声'];
const HAN = /[一-鿿]/;

export const writableOf = (answer: string): string => [...answer].filter((c) => HAN.test(c)).slice(0, 4).join('');

// Every whitespace-separated token must be a pinyin syllable, else nothing (the answer is not pinyin).
export const pinyinOf = (answer: string): PinyinParts[] => {
  const tokens = answer.trim().split(/\s+/).filter(Boolean);
  const parts = tokens.map(splitPinyin);
  return tokens.length && parts.every((p) => p !== null) ? (parts as PinyinParts[]) : [];
};

const toneNote = (p: PinyinParts) => (p.tone ? `${TONE[p.tone]}，声调标在 ${p.markOn} 上` : '轻声，不标声调');
const pairNote = (p: PinyinParts) => (p.tone && /iu|ui/.test(p.final) ? [`i、u 在一起，声调标在后面的 ${p.markOn} 上`] : []);

export const pinyinSteps = (p: PinyinParts): { formula: string; notes: string[] } => ({
  formula: p.whole ? p.syllable : `${p.initial ? `${p.initial} + ` : ''}${p.final} → ${p.syllable}`,
  notes: [
    ...(p.whole ? ['整体认读音节，直接读，不用拼'] : []),
    ...(p.dotsDropped ? [`ü 遇到 ${p.initial} 去掉两点，写成 ${p.final.replace('ü', 'u')}`] : []),
    toneNote(p),
    ...pairNote(p),
  ],
});

export const pinyinSpeech = (parts: readonly PinyinParts[]): string => parts.map((p) => {
  if (p.whole) return `${p.syllable}：整体认读音节，${TONE[p.tone]}。`;
  return `${p.syllable}：${p.initial ? `声母 ${p.initial}，` : ''}韵母 ${p.final}，${TONE[p.tone]}。`;
}).join('');
