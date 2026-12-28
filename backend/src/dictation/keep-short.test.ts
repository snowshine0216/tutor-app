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
  expect(keepCorrection(heard, '黄你紫我红她丑丛')).toBe(true);
  expect(keepCorrection(heard, '黄你紫我红她丑花')).toBe(false);
  expect(keepCorrection('晚风吹树叶', '晚风吹草地')).toBe(true);
});
