import { describe, expect, it } from 'vitest';
import { diffLines } from './staged';

describe('diffLines', () => {
  it('collects added and removed lines without the file headers', () => {
    const diff = ['diff --git a/x b/x', '--- a/CLAUDE.md', '+++ b/CLAUDE.md', '@@ -3 +3 @@', '-| R7 | old |', '+| R7 | new |', ' context'].join('\n');
    expect(diffLines(diff)).toEqual({ added: [{ path: 'CLAUDE.md', text: '| R7 | new |' }], removed: [{ path: 'CLAUDE.md', text: '| R7 | old |' }] });
  });
  it('attributes lines of a deleted file to its old path', () => {
    const diff = ['--- a/qa/old.ts', '+++ /dev/null', '@@ -1 +0,0 @@', '-gone'].join('\n');
    expect(diffLines(diff).removed).toEqual([{ path: 'qa/old.ts', text: 'gone' }]);
  });
});
