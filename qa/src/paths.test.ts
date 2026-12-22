import { mkdtempSync, realpathSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { canonicalPath } from './paths';

const tmp = () => realpathSync(mkdtempSync(join(tmpdir(), 'paths-')));

describe('canonicalPath (T107 review #10)', () => {
  it('removes ., .. and duplicate slashes, from the given base, for a path that does not exist', () => {
    expect(canonicalPath('a/./b/../c//d', '/no/such/base')).toBe('/no/such/base/a/c/d');
    expect(canonicalPath('/x//y/../z', '/ignored')).toBe('/x/z');
    expect(canonicalPath('/', '/')).toBe('/');
  });

  it('resolves a symlinked directory in the middle of a not-yet-existing path', () => {
    const dir = tmp();
    const target = tmp();
    symlinkSync(target, join(dir, 'link'));
    expect(canonicalPath('link/new/file', dir)).toBe(join(target, 'new/file'));
  });

  // a chain of `n` dangling links whose last hop ends at <dir>/missing/.env
  const chain = (dir: string, n: number) => {
    Array.from({ length: n }, (_, i) => symlinkSync(i === 0 ? join(dir, 'missing/.env') : join(dir, `l${i - 1}`), join(dir, `l${i}`)));
    return join(dir, `l${n - 1}`);
  };

  it('follows a dangling symlink chain up to a bound and never loops on a cycle', () => {
    const dir = tmp();
    expect(canonicalPath(chain(dir, 16), '/')).toBe(join(dir, 'missing/.env'));
    const longer = tmp();
    expect(canonicalPath(chain(longer, 17), '/')).not.toBe(join(longer, 'missing/.env'));
    const loop = tmp();
    symlinkSync(join(loop, 'b'), join(loop, 'a'));
    symlinkSync(join(loop, 'a'), join(loop, 'b'));
    expect(canonicalPath('a', loop)).toContain('a');
  });
});
