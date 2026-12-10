import { describe, it, expect } from 'vitest';
import { CHILD_TABS, PARENT_TABS } from './nav';

describe('navigation', () => {
  it('has the three child tabs in order', () => {
    expect(CHILD_TABS.map((t) => t.path)).toEqual(['/check', '/practice', '/talk']);
  });
  it('has the five parent pages, model calls last', () => {
    expect(PARENT_TABS.map((t) => t.path)).toEqual([
      '/parent/dashboard', '/parent/settings', '/parent/lab', '/parent/costs', '/parent/trace',
    ]);
  });
});
