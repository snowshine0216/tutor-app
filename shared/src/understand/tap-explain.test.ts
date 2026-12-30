import { expect, it } from 'vitest';
import { unmatchedBirdsItem } from './__fixtures__/choice-items';
import { startUnderstand, stepUnderstand } from './engine';

it('asks the explain call when a tapped piece has no matching part and no key word', { meta: { guards: ['R402.13'] } }, () => {
  const item = unmatchedBirdsItem();
  const start = startUnderstand(item);
  const look = stepUnderstand(start.state, { type: 'child', text: '好' });
  const sentence = stepUnderstand(look.state, { type: 'child', text: '剩下' });
  const hard = stepUnderstand(sentence.state, { type: 'dont_understand' });
  const tapped = stepUnderstand(hard.state, { type: 'tap', part: 'There are 18 birds.' });
  expect(tapped.effects.some((e) => e.kind === 'explain')).toBe(true);
  expect(tapped.effects.some((e) => e.kind === 'say' && /我们看这一小句/.test(e.text))).toBe(false);
});
