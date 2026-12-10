import { describe, it, expect } from 'vitest';
import { keepUpdate, keptValue } from './keep';

describe('kept page state', () => {
  it('a missing key reads as the initial value', () => {
    expect(keptValue({}, 'check.phase', 'pick')).toBe('pick');
    expect(keptValue({ 'check.phase': 'done' }, 'check.phase', 'pick')).toBe('done');
  });
  it('sets a value without touching other keys or the old store', () => {
    const before = { a: 1 };
    const after = keepUpdate(before, 'b', 2, 0);
    expect(after).toEqual({ a: 1, b: 2 });
    expect(before).toEqual({ a: 1 });
  });
  it('a function update sees the previous value, or the initial one', () => {
    const inc = (n: number) => n + 1;
    expect(keepUpdate({}, 'n', inc, 10)).toEqual({ n: 11 });
    expect(keepUpdate({ n: 3 }, 'n', inc, 10)).toEqual({ n: 4 });
  });
  it('stores a function-free undefined/null value as a real value', () => {
    expect(keepUpdate({ r: { x: 1 } }, 'r', null, { x: 0 })).toEqual({ r: null });
  });
});
