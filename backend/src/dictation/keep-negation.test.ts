import { expect, it } from 'vitest';
import { keepCorrection } from './keep';

const negativePairs = [
  ...Array.from('不没别未无莫勿', (word) => [`我${word}喜欢数学`, '我很喜欢数学']),
  ...['not', 'no', 'never', 'none', 'nobody', 'nothing', 'without', 'cannot', "DON'T", 'won’t', "mustn't"]
    .map((word) => [`I ${word} go`, 'I can go']),
];

it('refuses correction edits that touch negation tokens on either side', { meta: { guards: ['R383.21'] } }, () => {
  for (const [negative, positive] of negativePairs) {
    expect(keepCorrection(negative, positive), `${negative} → ${positive}`).toBe(false);
    expect(keepCorrection(positive, negative), `${positive} → ${negative}`).toBe(false);
  }
});

it('normalizes curly apostrophes and allows removal of immediate negation repeats', { meta: { guards: ['R383.22'] } }, () => {
  expect(keepCorrection('我不不喜欢', '我不喜欢')).toBe(true);
  expect(keepCorrection('I DON’T go', "I don't go")).toBe(true);
  expect(keepCorrection("I don’t don't go", "I don't go")).toBe(true);
  expect(keepCorrection("I don't go don't", "I don't go")).toBe(false);
});
