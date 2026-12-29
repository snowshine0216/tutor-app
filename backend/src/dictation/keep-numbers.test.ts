import { expect, it } from 'vitest';
import { keepCorrection } from './keep';

it('protects English numbers, ordinals, plurals, and numbers joined to letters', { meta: { guards: ['R383.24'] } }, () => {
  const pairs = [
    ['twelfth', 'twentieth'], ['eleventh', 'twelfth'], ['thirteenth', 'thirtieth'], ['million', 'billion'],
    ['once', 'twice'], ['twice', 'thrice'], ['seventies', 'eighties'], ['tens', 'hundreds'], ['twenties', 'thirties'],
    ['halves', 'quarters'], ['dozens', 'trillions'], ['hundredth', 'thousandth'], ['millionth', 'ninetieth'],
    ['1st', '1nd'], ['2nd', '2rd'], ['3rd', '3th'], ['21st', '21th'], ['5pm', '5am'], ['3D', '3B'], ['A4', 'B4'],
  ];
  for (const [heard, corrected] of pairs) {
    expect(keepCorrection(`We said ${heard} today`, `We said ${corrected} today`), `${heard} → ${corrected}`).toBe(false);
  }
  expect(keepCorrection('I counted two million dots', 'I counted two billion dots')).toBe(false);
});

it('preserves the grouping of number words and adjacent quantity symbols', { meta: { guards: ['R383.25'] } }, () => {
  expect(keepCorrection('我做了十，五个是对的', '我做了十五个是对的')).toBe(false);
  expect(keepCorrection('二十三个', '二十，三个')).toBe(false);
  expect(keepCorrection('我考了一百。二十个同学来了', '我考了一百二十个同学来了')).toBe(false);
  expect(keepCorrection('We saw twenty-one birds', 'We saw twenty one birds')).toBe(true);
  expect(keepCorrection('We saw twenty, one bird', 'We saw twenty one bird')).toBe(false);
  for (const symbol of ['%', '‰', '°', '℃', '¥', '$', '€', '£']) {
    expect(keepCorrection(`记录了50${symbol}`, '记录了50'), symbol).toBe(false);
    expect(keepCorrection('记录了50', `记录了50${symbol}`), symbol).toBe(false);
  }
});

it('keeps non-arithmetic homophones and protects operators near a number', { meta: { guards: ['R383.26'] } }, () => {
  expect(keepCorrection('回加', '回家')).toBe(true);
  expect(keepCorrection('参家', '参加')).toBe(true);
  expect(keepCorrection('三加五', '三减五')).toBe(false);
  expect(keepCorrection('三再加苹果', '三再摘苹果')).toBe(false);
});

it('refuses seeded punctuation changes between number words', { meta: { guards: ['R383.27'] } }, () => {
  const numbers = ['二十二', '好几万', '一百二十', 'twenty one', 'two million', 'seventy thousand'];
  let seed = 16041;
  for (let run = 0; run < 60; run += 1) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const group = numbers[seed % numbers.length];
    const at = group.includes(' ') ? group.indexOf(' ') : group.length - 1;
    const punctuation = ['，', '。', '?', '、'][(seed >>> 17) % 4];
    const split = group.slice(0, at) + punctuation + group.slice(at);
    expect(keepCorrection(`记录 ${group} 如上`, `记录 ${split} 如上`)).toBe(false);
    expect(keepCorrection(`记录 ${split} 如上`, `记录 ${group} 如上`)).toBe(false);
  }
});
