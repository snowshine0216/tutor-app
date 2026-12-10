import { describe, it, expect } from 'vitest';
import { nextSlot } from './schedule';

describe('nextSlot (gap-free playback of reply chunks)', () => {
  it('plays right after the queued audio, or now (plus a small lead) when the queue ran dry', () => {
    expect(nextSlot(1.0, 1.5, 0.2)).toEqual({ start: 1.5, end: 1.7 });
    expect(nextSlot(2.0, 1.5, 0.2)).toEqual({ start: 2.05, end: 2.25 });
  });
});
