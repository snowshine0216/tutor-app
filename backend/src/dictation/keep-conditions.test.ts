import { expect, it } from 'vitest';
import { allowedHunk, keepCorrection } from './keep';
import { removesRepeat } from './keep-repeat';
import { tokenizeCorrection } from './keep-tokens';

it('rejects a number on the heard side of a replacement hunk', { meta: { guards: ['R383.66'] } }, () => {
  const hunk = { heardAt: 0, correctedAt: 0, deleted: 1, inserted: 1 };
  expect(allowedHunk(tokenizeCorrection('三'), tokenizeCorrection('猫'), hunk)).toBe(false);
});

it('keeps a comma-separated stutter removal and a joined word that fill a clause', { meta: { guards: ['R383.67'] } }, () => {
  expect(keepCorrection('早饭后，去玩，去玩，回家', '早饭后，去玩，回家')).toBe(true);
  expect(keepCorrection('我想去，ice cream，很开心。', '我想去，icecream，很开心。')).toBe(true);
});

it('refuses partial-sentence repeats across a sentence end and whole-sentence repeats at text edges', { meta: { guards: ['R383.68'] } }, () => {
  expect(keepCorrection('我快。快走', '我快。走')).toBe(false);
  expect(keepCorrection('快。快快走', '快。快走')).toBe(false);
  expect(keepCorrection('走快快。快', '走快快。')).toBe(false);
  expect(removesRepeat([...'快快快走'], 2, 1, new Set([1]))).toBe(false);
  expect(removesRepeat([...'走快快快'], 1, 1, new Set([3]))).toBe(false);
});

it('protects standalone arithmetic symbols and Chinese operators two tokens before a numeral', { meta: { guards: ['R383.69'] } }, () => {
  expect(keepCorrection('爸爸妈妈去公园看+号', '爸爸妈妈去公园看猫号')).toBe(false);
  expect(keepCorrection('我们准备减掉三颗糖', '我们准备换掉三颗糖')).toBe(false);
  expect(keepCorrection('我们准备减掉好颗糖', '我们准备换掉好颗糖')).toBe(true);
});

it("protects n't negation contractions even when character budget allows the edit", { meta: { guards: ['R383.70'] } }, () => {
  const prefix = 'Yesterday we went to the park, I ';
  expect(keepCorrection(`${prefix}won't go`, `${prefix}can go`)).toBe(false);
  expect(keepCorrection(`${prefix}can go`, `${prefix}won't go`)).toBe(false);
});
