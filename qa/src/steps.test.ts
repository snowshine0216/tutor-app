import { describe, expect, it } from 'vitest';
import { VERIFY_STEPS } from './steps';

describe('VERIFY_STEPS', () => {
  it('T48: runs the journeys, after the build they drive', () => {
    const names = VERIFY_STEPS.map((s) => s.name);
    expect(names).toContain('e2e');
    expect(names.indexOf('e2e')).toBeGreaterThan(names.indexOf('build'));
  });

  it('T55c: mutation testing runs inside verify, after the tests it grades (parent 2026-12-12)', () => {
    const names = VERIFY_STEPS.map((s) => s.name);
    expect(names).toContain('mutate');
    expect(names.indexOf('mutate')).toBeGreaterThan(names.indexOf('test'));
    expect(VERIFY_STEPS.find((s) => s.name === 'mutate')?.command).toBe('npm run -s mutate');
  });
});
