import { describe, expect, it } from 'vitest';
import { VERIFY_STEPS } from './steps';

describe('VERIFY_STEPS', () => {
  it('T48: runs the journeys, after the build they drive', () => {
    const names = VERIFY_STEPS.map((s) => s.name);
    expect(names).toContain('e2e');
    expect(names.indexOf('e2e')).toBeGreaterThan(names.indexOf('build'));
  });
});
