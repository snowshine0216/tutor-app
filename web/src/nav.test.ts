import { describe, it, expect } from 'vitest';
import app from './App.tsx?raw';
import { CHILD_TABS, PARENT_TABS } from './nav';

describe('navigation', () => {
  it('has five child tabs with Today first', () => {
    expect(CHILD_TABS.map((t) => t.path)).toEqual(['/today', '/check', '/read', '/practice', '/talk']);
  });
  it('sends the root and unknown addresses to Today while /talk fallback stays Check homework', { meta: { guards: ['R396.8'] } }, () => {
    expect(app).toMatch(/<Route path="\/" element=\{<Navigate to="\/today" replace \/>\}/);
    expect(app).toMatch(/<Route path="\*" element=\{<Navigate to="\/today" replace \/>\}/);
    expect(app).toMatch(/followup \? <Talk \/> : <Navigate to="\/check" replace \/>/);
  });
  it('has the six parent pages, model calls last', () => {
    expect(PARENT_TABS.map((t) => t.path)).toEqual([
      '/parent/dashboard', '/parent/knowledge', '/parent/settings', '/parent/lab', '/parent/costs', '/parent/trace',
    ]);
  });
});
