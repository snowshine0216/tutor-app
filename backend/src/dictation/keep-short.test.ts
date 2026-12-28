import { expect, it } from 'vitest';
import { keepCorrection } from './keep';

it('keeps one anchored edit in a very short text and refuses a rewrite', { meta: { guards: ['R383.31'] } }, () => {
  expect(keepCorrection('今天下雨', '明天下雪')).toBe(false);
  expect(keepCorrection('好', '坏')).toBe(false);
  expect(keepCorrection('公圆', '公园')).toBe(true);
  expect(keepCorrection('公圆里', '公园里')).toBe(true);
  expect(keepCorrection('今天下雨', '今天下雪')).toBe(true);
  expect(keepCorrection('好', '好！')).toBe(true);
  expect(keepCorrection('我，我想吃', '我想吃')).toBe(true);
});

it('rounds the one-third budget up and rejects edits above that budget', { meta: { guards: ['R383.32'] } }, () => {
  const heard = '甲你乙我丙她丑丛';
  expect(keepCorrection(heard, '黄你紫我红她丑丛')).toBe(false);
  expect(keepCorrection(heard, '黄你紫我红她丑花')).toBe(false);
  expect(keepCorrection('晚风吹树叶', '晚风吹草地')).toBe(false);
});

it('accepts edits at the rounded-down budget and refuses one more', { meta: { guards: ['R383.52'] } }, () => {
  const cases = [[1, 0], [2, 1], [3, 1], [5, 1], [6, 2], [8, 2], [9, 3]] as const;
  for (const [heardLength, allowed] of cases) {
    const heard = '甲乙丙丁戊己庚辛壬'.slice(0, heardLength);
    const corrected = (changes: number) => '红黄紫蓝'.slice(0, changes) + heard.slice(changes) + '。';
    expect.soft(keepCorrection(heard, corrected(allowed)), `${allowed} of ${heardLength}`).toBe(true);
    expect.soft(keepCorrection(heard, corrected(allowed + 1)), `${allowed + 1} of ${heardLength}`).toBe(false);
  }
});
