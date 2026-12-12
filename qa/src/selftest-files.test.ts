import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseSeed } from './selftest';

// The seeded bugs of `npm run verify:selftest` (T56). A seed that no longer applies proves nothing, so normal verify
// notices the drift here instead of the next selftest run. `--cached` checks against the index, which is HEAD in the
// selftest's own worktree, where the seed is already applied to the files.
const DIR = new URL('../selftest/', import.meta.url);
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const files = readdirSync(DIR).filter((f) => f.endsWith('.patch')).sort();

describe('qa/selftest/*.patch', () => {
  it('seeds the five bugs the spec names (Rule 3.6, T56) and the pageFor variant C4 used to miss (T56b)', () => {
    expect(files).toEqual(['compare-flip.patch', 'explain-twice.patch', 'pagefor-inline.patch', 'pagefor-revert.patch', 'test-live-data.patch', 'unmapped-route.patch']);
  });

  it.each(files)('%s has a header verify:selftest can judge', (f) => {
    expect(() => parseSeed(f.replace(/\.patch$/, ''), readFileSync(new URL(f, DIR), 'utf8'))).not.toThrow();
  });

  it.each(files)('%s still applies to HEAD', (f) => {
    const r = spawnSync('git', ['apply', '--check', '--cached', fileURLToPath(new URL(f, DIR))], { cwd: ROOT, encoding: 'utf8' });
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
  });
});
