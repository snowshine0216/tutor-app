import { expect, it } from 'vitest';
import { keepCorrection } from './keep';

const seeded = (seed: number) => {
  let state = seed;
  return (limit: number) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor(state / 2 ** 32 * limit);
  };
};

it('refuses adding or removing punctuation inside seeded number literals', () => {
  const pick = seeded(16001);
  for (let run = 0; run < 60; run += 1) {
    const left = 1 + pick(999);
    const right = 1 + pick(999);
    const separator = ['.', ',', ':', '/', '-'][pick(5)];
    const plain = `记下${left}${right}这个数字`;
    const punctuated = `记下${left}${separator}${right}这个数字`;
    expect(keepCorrection(plain, punctuated)).toBe(false);
    expect(keepCorrection(punctuated, plain)).toBe(false);
  }
});

const sentences = [
  '清晨爸爸带我散步欣赏晚霞。', '傍晚我在草坪观察蝴蝶飞舞。',
  '午后猫咪躺在阳台晒着太阳。', '雨停朋友捡起树叶做成书签。',
  '妈妈烤了香甜可口的莓果蛋糕。', '我坐公交到河边看白鹭捕鱼。',
];
const foreign = '紫鲸吞咽暖流掀涌波澜。';
const sample = (pick: ReturnType<typeof seeded>, run: number) =>
  Array.from({ length: 2 + run % 27 }, () => sentences[pick(sentences.length)]).join('').slice(0, 400);

it('keeps seeded small non-number edits and removal of doubled fragments', () => {
  const pick = seeded(16031);
  for (let run = 0; run < 90; run += 1) {
    const text = sample(pick, run).replaceAll('。', '');
    const at = pick(text.length - 6);
    const count = 1 + pick(2);
    const changed = text.slice(0, at) + '彩虹'.slice(0, count) + text.slice(at + count);
    const fragment = text.slice(at, at + 1 + pick(6));
    const doubled = text.slice(0, at) + fragment + text.slice(at);
    expect(keepCorrection(text, changed), changed).toBe(true);
    expect(keepCorrection(doubled, text), doubled).toBe(true);
    expect(keepCorrection(text, doubled), doubled).toBe(false);
  }
});

it('refuses seeded whole-sentence edits and changes to a number token', () => {
  const pick = seeded(16032);
  for (let run = 0; run < 90; run += 1) {
    const text = sample(pick, run);
    const number = 1 + pick(999);
    const parts = text.split('。');
    const at = pick(parts.length - 1);
    const without = parts.filter((_, i) => i !== at).join('。');
    const withExtra = parts.flatMap((part, i) => i === at ? [foreign.slice(0, -1), part] : [part]).join('。');
    const swapped = parts.map((part, i) => i === at ? foreign.slice(0, -1) : part).join('。');
    expect(keepCorrection(text, without), text).toBe(false);
    expect(keepCorrection(text, withExtra)).toBe(false);
    expect(keepCorrection(text, swapped)).toBe(false);
    expect(keepCorrection(`买了${number}颗糖。${text}`, `买了${number + 1}颗糖。${text}`)).toBe(false);
  }
});
