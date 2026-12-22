// The listing behind `npm run guards`.
import { describe, expect, it } from 'vitest';
import { guardsOf, testSource } from './fixture';
import { guardList, nextCorrection } from './list';

const guards = guardsOf([testSource('ten', "'R10.1'"), testSource('two', "'R2.10', 'R2.2'")].join('\n'));

describe('guard listing', () => {
  it('lists key, file and title in key order, or one correction', () => {
    expect(guardList(guards)).toEqual(['R2.2 → qa/src/a.test.ts :: two', 'R2.10 → qa/src/a.test.ts :: two', 'R10.1 → qa/src/a.test.ts :: ten']);
    expect(guardList(guards, 'R10')).toEqual(['R10.1 → qa/src/a.test.ts :: ten']);
    expect(guardList(guards, 'R1')).toEqual([]);
  });

  it('orders the cases of one correction by number, not by text', () => {
    const cases = guardsOf(testSource('t', "'R3.10', 'R3.1', 'R3.2', 'R3.11', 'R3.3'"));
    expect(guardList(cases).map((line) => line.split(' ')[0])).toEqual(['R3.1', 'R3.2', 'R3.3', 'R3.10', 'R3.11']);
  });

  it('gives a number above both the guards and the ledger', () => {
    expect(nextCorrection(guards, [])).toBe('R11');
    expect(nextCorrection(guards, ['R230'])).toBe('R231');
    expect(nextCorrection([], [])).toBe('R1');
  });
});
