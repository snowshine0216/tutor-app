import { expect, it } from 'vitest';
import { keepCorrection } from './keep';

it('protects unpunctuated English negations and Chinese 否 and 非', { meta: { guards: ['R383.33'] } }, () => {
  const negatives = ['cant', 'dont', 'wont', 'didnt', 'doesnt', 'isnt', 'arent', 'wasnt', 'werent', 'couldnt', 'wouldnt', 'shouldnt', 'havent', 'hasnt', 'hadnt'];
  for (const word of negatives) {
    expect(keepCorrection(`She ${word} go`, 'She can go'), word).toBe(false);
    expect(keepCorrection('She can go', `She ${word} go`), word).toBe(false);
  }
  expect(keepCorrection('确认答复是否定', '确认答复是肯定')).toBe(false);
  expect(keepCorrection('这件事非常麻烦', '这件事平常麻烦')).toBe(false);
});

it('refuses excess punctuation and keeps punctuation within the limit', { meta: { guards: ['R383.34'] } }, () => {
  expect(keepCorrection('你好', '你好！？！！！？')).toBe(false);
  expect(keepCorrection('你好', '你好！？！！！')).toBe(true);
  expect(keepCorrection('36.5度', '36.5度！')).toBe(true);
  expect(keepCorrection('早晨去散步', '早晨去散步   ')).toBe(true);
});
