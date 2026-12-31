import { expect, it } from 'vitest';
import { expectLinearGrowth } from '../../../shared/src/test-growth';
import { keepCorrection } from './keep';

const sentence = '爸爸陪我散步欣赏晚霞。';
const diary = sentence + '窗外能看见满地落叶。'.repeat(9) + '我们来到草地观察蝴蝶。起风。';
const extra = '紫鲸吞咽暖流掀涌波澜。';

it('refuses edits to number literals, number words and arithmetic', { meta: { guards: ['R383.1'] } }, () => {
  const pairs = [
    ['这里有三万个人', '这里有三个人'], ['我们三点半回家', '我们三点回家'],
    ['I have five apples', 'I have four apples'], ['三万', '三亿'], ['３', '４'],
    ['36.5度', '365度'], ['1/2个', '12个'], ['10:30', '1030'], ['23', '2.3'], ['36.5', '365'],
    ['三加五', '三减五'], ['3+5', '3-5'], ['三点回来', '三分回来'], ['半分', '半点'],
    ['Mia came FIRST', 'Mia came last'], ['我有俩猫', '我有仨猫'],
  ];
  for (const [heard, corrected] of pairs) {
    expect(keepCorrection(heard, corrected), `${heard} → ${corrected}`).toBe(false);
  }
});

it('refuses insertions including whole sentences and extra repeats', { meta: { guards: ['R383.2'] } }, () => {
  expect(keepCorrection(diary, extra + diary)).toBe(false);
  expect(keepCorrection('我去公园玩。', '我去公园玩。'.repeat(3))).toBe(false);
  expect(keepCorrection('我喜欢数学', '我不喜欢数学')).toBe(false);
});

it('refuses deletions unless they remove an immediate repeat', { meta: { guards: ['R383.3'] } }, () => {
  expect(keepCorrection(diary, diary.slice(sentence.length))).toBe(false);
  expect(keepCorrection('今天下雨。好冷。', '今天下雨。')).toBe(false);
  expect(keepCorrection('我不喜欢数学', '我喜欢数学')).toBe(false);
});

it('refuses replacement hunks that are too large or too unequal', { meta: { guards: ['R383.4'] } }, () => {
  const tail = '今天天气温暖明媚适合散步野餐。';
  expect(keepCorrection(diary, extra + diary.slice(sentence.length))).toBe(false);
  expect(keepCorrection('树林里有' + tail, '蝴蝶飞舞' + tail)).toBe(true);
  expect(keepCorrection('树林有' + tail, '蝴' + tail)).toBe(false);
  expect(keepCorrection('笑' + tail, '蝴蝶飞' + tail)).toBe(false);
  expect(keepCorrection('树林里满地' + tail, '蝴蝶飞来舞' + tail)).toBe(false);
});

it('limits changes both across the text and in each twelve-token window', { meta: { guards: ['R383.5'] } }, () => {
  expect(keepCorrection('甲你乙我丙她丑丛', '黄你紫我红她丑丛')).toBe(false);
  const tail = '，在午后的草地上开心地跑过来又跑过去';
  expect(keepCorrection('甲你乙我丙她丁他戊猫' + tail, '黄你紫我红她青他蓝猫' + tail)).toBe(false);
  expect(keepCorrection('甲你乙我丙她丁他猫在戊' + tail, '黄你紫我红她青他猫在蓝' + tail)).toBe(false);
  expect(keepCorrection('甲你乙我丙她丁他猫在谷风戊' + tail, '黄你紫我红她青他猫在谷风蓝' + tail)).toBe(true);
});

it('refuses empty or punctuation-only corrections even for punctuation-only input', { meta: { guards: ['R383.6'] } }, () => {
  expect(keepCorrection('。', '！')).toBe(false);
  expect(keepCorrection('…', '')).toBe(false);
  expect(keepCorrection('-', '-')).toBe(false);
});

it('keeps small replacements, Latin words and adjacent repeated fragments', () => {
  const pairs = [
    ['今天去公圆。' + diary, '今天去公园。' + diary],
    ['公圆' + diary + '小送鼠', '公园' + diary + '小松鼠'],
    ['We found an outlet', 'We found an apple'], ['story book', 'storybook', false],
    ["ＤＯＮ'T Touch", "don't touch"], ['还有画还有画画', '还有画画'],
    ['我们今天画蝶画蝶很开心', '我们今天画蝶很开心'],
    ['画蝶画蝶真好看', '画蝶真好看'], ['回家画蝶画蝶', '回家画蝶'], ['去去去', '去', false],
  ] as const;
  for (const [heard, corrected, kept = true] of pairs) {
    expect(keepCorrection(heard, corrected), `${heard} → ${corrected}`).toBe(kept);
  }
});

it('finishes a thousand-token alignment well under a second', () => {
  const heard = '花草树木'.repeat(250);
  const corrected = '华' + heard.slice(1, -1) + '目';
  expect(keepCorrection(heard, corrected)).toBe(true);
  expectLinearGrowth((n) => {
    const h = '花草树木'.repeat(n);
    keepCorrection(h, '华' + h.slice(1, -1) + '目');
  }, { start: 50, maxN: 250, maxRatio: 25, reason: 'correctionHunks builds an (|heard|+1) x (|corrected|+1) DP grid (quadratic by design)', label: 'keepCorrection alignment' });
});
