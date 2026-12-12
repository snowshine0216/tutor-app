import { describe, expect, it } from 'vitest';
import { addedFixtures } from './lab-cleanup';

// T57 (Codex P3 #1): the Lab journeys removed every fixture on the server, even ones they had not made.
describe('addedFixtures', () => {
  it('lists only the fixtures that appeared during the journey', () => {
    expect(addedFixtures(['a', 'b'], ['a', 'b', 'c'])).toEqual(['c']);
  });
  it('leaves a standard answer that was there before, even if the journey failed early', () => {
    expect(addedFixtures(['parent-label'], ['parent-label'])).toEqual([]);
  });
});
