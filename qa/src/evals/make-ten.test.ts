import { describe, expect, it } from 'vitest';
import { crossingOf, throughTen } from './make-ten';

describe('crossingOf: the calculation in a question that crosses ten (T53d)', () => {
  it.each([
    ['8 + 5 = ___', '8 + 5'], ['10 ○ 5 + 6', '5 + 6'], ['16 − 8 ○ 9', '16 - 8'],
    ['11 - (        ) = 3', '11 - 3'], ['□ + 5 = 13', '13 - 5'], ['7 + □ = 15', '15 - 7'], ['□ - 6 = 7', '6 + 7'], ['11 - ? = 3', '11 - 3'], ['？ + 5 = 13', '13 - 5'],
  ])('%s → %s', (q, calc) => {
    expect(crossingOf(q)).toBe(calc);
  });

  it.each(['19 - 7 = ___', '3 + 4 = ___', '4 + 6 = ___', '20 - 8 = ___', '12 + 5 = ___', '十七写作 (  )', '车上有8人，上来5人，现在有几人？'])('%s does not', (q) => {
    expect(crossingOf(q)).toBeNull();
  });
});

describe('throughTen: an explanation goes through 10', () => {
  it.each(['4 + 6 = 10，10 + 1 = 11', '16 分成 10 和 6，10 - 8 = 2', '7 再要 3 个就凑成 10', '先给7添3个●，7就变成10啦。10再加剩下的3个，就是13', '再把 3 和 10 合起来：3 + 10 = 13'])('%s', (t) => {
    expect(throughTen(t)).toBe(true);
  });

  it.each(['先凑十', '用破十法', '先凑十。我们从 8 一个一个往后数。数到 13。答案是 13。', '数一数一共 11 个', '10 比 11 小', '11 - 3 = 8', '100 - 2 = 98', '左边是 10，10 个●比 11 个●少 1 个', '从9接着往后数：10、11、12'])('not: %s', (t) => {
    expect(throughTen(t)).toBe(false);
  });
});
