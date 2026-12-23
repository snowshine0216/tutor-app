// The edges of the work budget and of what is charged to it, without folders or long commands.
import { describe, expect, it } from 'vitest';
import { duringOneCall, once, spend } from './bash-memo';
import { chargePath, matches } from './bash-paths';
import { expand } from './bash-vars';

const BUDGET = 300_000;
const fits = (run: () => unknown) => duringOneCall(() => { run(); return true; }, false);
const long = 'a'.repeat(40);

describe('T109 G2: the edges of the work budget', () => {
  it('spending the whole budget is allowed, one unit more is refused', () => {
    expect(fits(() => spend(BUDGET))).toBe(true);
    expect(fits(() => { spend(BUDGET); spend(1); })).toBe(false);
    expect(fits(() => spend(BUDGET + 1))).toBe(false);
    const failing = () => { spend(BUDGET); throw new Error('other'); };
    expect(() => duringOneCall(failing, 'refused')).toThrow('other');
  });

  it('one call computes a thing once', () => {
    expect(duringOneCall(() => [once('k', () => 1), once('k', () => 2), once('j', () => 3)], [])).toEqual([1, 1, 3]);
  });

  // Each row: a pattern, a name and the units its backtracking costs. Small, so that a mutant that charges too little
  // fails at once: without the charge, the matches in bash-budget.growth.test.ts run for minutes.
  it.each([
    ['*a*a*b', long, 10], [`${'*a'.repeat(12)}*b`, 'a'.repeat(16), 13], ['+(a)+(a)?b', 'a'.repeat(10), 60],
  ])('a match is charged for its backtracking before it runs: %s', (pattern, name, units) => {
    const withLeft = (left: number) => fits(() => { spend(BUDGET - left); matches(pattern, name); });
    expect([withLeft(units - 1), withLeft(units)]).toEqual([false, true]);
  });

  it('an ordinary match and an ordinary path cost little', () => {
    for (const pattern of ['*', 'a*', '*a*a*', '+(a)']) expect.soft(fits(() => matches(pattern, 'aaaa')), pattern).toBe(true);
    expect(fits(() => matches('*a*a*', long))).toBe(true);
    expect(fits(() => chargePath('/a/b/c', '/d'))).toBe(true);
  });

  it('a path of thousands of components costs more than the budget', () => {
    expect(fits(() => chargePath('a/'.repeat(2_000)))).toBe(true);
    expect(fits(() => chargePath('a/'.repeat(16_000)))).toBe(false);
    expect(fits(() => chargePath('x', 'a/'.repeat(16_000)))).toBe(false);
  });
});

it('charges the bytes of a variable value before expanding it', () => {
  const withLeft = (left: number) => fits(() => {
    spend(BUDGET - left);
    expand('$X', { X: ['a'.repeat(11)] });
  });
  expect([withLeft(4), withLeft(5)]).toEqual([false, true]);
});
