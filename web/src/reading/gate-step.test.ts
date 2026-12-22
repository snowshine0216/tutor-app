import { expect, it } from 'vitest';
import { gateStep } from './listen-gate';

const pending = { settled: false, auto: true, lesson: 'L1', said: '', question: 1, phase: 'idle' };
const masks = Array.from({ length: 64 }, (_, i) => i);

it.each(masks)('orders invalidations before release for change mask %i', (mask) => {
  const next = {
    auto: !(mask & 1),
    lesson: mask & 2 ? 'L2' : 'L1',
    said: mask & 4 ? 'x' : '',
    question: mask & 8 ? 2 : 1,
    phase: mask & 16 ? 'live' : 'idle',
    settled: Boolean(mask & 32),
  };
  const invalidations = [...(mask & 7 ? ['cancel'] : []), ...(mask & 24 ? ['drop'] : [])];
  expect(gateStep(pending, next)).toEqual(next.settled ? [...invalidations, 'release'] : invalidations);
  expect(gateStep(next, pending)).toEqual(invalidations);
});
