import { describe, it, expect } from 'vitest';
import app from './App.tsx?raw';
import { CHILD_TABS, PARENT_TABS } from './nav';

describe('navigation', () => {
  it('has five child tabs with Today first', () => {
    expect(CHILD_TABS.map((t) => t.path)).toEqual(['/today', '/check', '/read', '/practice', '/talk']);
  });
  it('still sends the root to Check homework', () => {
    expect(app).toMatch(/<Route path="\/" element=\{<Navigate to="\/check" replace \/>\}/);
  });
  it('has the six parent pages, model calls last', () => {
    expect(PARENT_TABS.map((t) => t.path)).toEqual([
      '/parent/dashboard', '/parent/knowledge', '/parent/settings', '/parent/lab', '/parent/costs', '/parent/trace',
    ]);
  });
});
