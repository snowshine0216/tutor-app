import { expect, it } from 'vitest';
import { keepCorrection } from './keep';

it('refuses repeat removal across sentence ends while keeping comma-separated stutters', { meta: { guards: ['R383.28'] } }, () => {
  expect(keepCorrection('我爱你。我爱你。', '我爱你。')).toBe(false);
  expect(keepCorrection('再见！再见！', '再见！')).toBe(false);
  expect(keepCorrection('路上遇到猫。猫。猫躲起来了', '路上遇到猫。猫躲起来了')).toBe(false);
  expect(keepCorrection('我，我，我想吃', '我想吃')).toBe(true);
  expect(keepCorrection('我、我想吃', '我想吃')).toBe(true);
});

it('refuses a replacement that crosses a sentence end on either side', { meta: { guards: ['R383.29'] } }, () => {
  expect(keepCorrection('天很蓝。好', '天很美')).toBe(false);
  expect(keepCorrection('I am happy. Yes.', 'I am sad.')).toBe(false);
  expect(keepCorrection('天很蓝', '天很美。好')).toBe(false);
  expect(keepCorrection('天很蓝', '天很美，好')).toBe(false);
  expect(keepCorrection('抬头天很蓝', '抬头天很美，好')).toBe(false);
  expect(keepCorrection('抬头天很蓝', '抬头天很美。好')).toBe(false);
});

it('refuses seeded additions and removals of a repeated short sentence', { meta: { guards: ['R383.30'] } }, () => {
  const fragments = ['雾', '好冷', '猫醒了', '天空晴朗', '春风吹过来', '白鹭飞过河面'];
  const endings = ['。', '！', '？', '!', '?', ';', '.', '…', '\n', '\r\n'];
  let state = 16042;
  for (let run = 0; run < 120; run += 1) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    const sentence = fragments[(state >>> 10) % fragments.length] + endings[(state >>> 18) % endings.length];
    const prefix = state % 2 ? '我坐在窗边画画。' : '';
    const suffix = state % 3 ? '妈妈在门口等我。' : '';
    const single = prefix + sentence + suffix;
    const doubled = prefix + sentence.repeat(2) + suffix;
    expect(keepCorrection(doubled, single), doubled).toBe(false);
    expect(keepCorrection(single, doubled), doubled).toBe(false);
  }
});
