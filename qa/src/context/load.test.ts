import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadWorld } from './load';

describe('CTX2 world loading is hermetic', () => {
  it('reads sources from a plain directory (no git repository, as in a Stryker sandbox) and skips copies and build output', () => {
    const root = mkdtempSync(join(tmpdir(), 'ctx-load-'));
    const put = (p: string) => { mkdirSync(join(root, p, '..'), { recursive: true }); writeFileSync(join(root, p), 'x'); };
    ['web/src/a.ts', 'docs/x.md', 'web/dist/b.ts', 'qa/runs/c.ts', '.stryker-tmp/sandbox-1/web/src/d.ts', 'web/node_modules/e.ts'].forEach(put);
    expect(Object.keys(loadWorld(root).files).sort()).toEqual(['docs/x.md', 'web/src/a.ts']);
  });
});
