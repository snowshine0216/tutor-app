import { lstatSync, readlinkSync, mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { classifyToolUse } from './guard';
import { handleEvent } from './hooks/pretool';
import { inspectPath } from './paths';

vi.mock('node:fs', async (load) => {
  const fs = await load<typeof import('node:fs')>();
  return { ...fs, lstatSync: vi.fn(fs.lstatSync), readlinkSync: vi.fn(fs.readlinkSync) };
});

const tmp = () => realpathSync(mkdtempSync(join(tmpdir(), 'links-')));
/** A fake repo: <root>/backend/data exists, so a link can point into it. */
const DATA = join('backend', 'data'); // only ever joined under a temp root, or the repo root as a mocked key; never opened
const repo = () => { const root = tmp(); mkdirSync(join(root, DATA), { recursive: true }); return root; };
const edit = (root: string, p: string) => classifyToolUse({ tool_name: 'Edit', tool_input: { file_path: p }, cwd: root }, root);
const chain = (dir: string, n: number, end: string) => {
  Array.from({ length: n }, (_, i) => symlinkSync(i === 0 ? end : join(dir, `l${i - 1}`), join(dir, `l${i}`)));
  return join(dir, `l${n - 1}`);
};

describe('T107 review N8: the guard classifies the logical and the physical path, and denies a link it cannot resolve', () => {
  afterEach(() => vi.restoreAllMocks());

  it('a 17-hop dangling chain ending at .env is denied by a named rule, not allowed', { meta: { guards: ['R206.1'] } }, () => {
    const root = repo();
    expect(edit(root, chain(root, 17, join(root, 'missing/.env')))).toMatchObject({ decision: 'deny', rule: 'G8' });
  });

  it('a 16-hop chain to .env is still the G7 denial, and a loop is a G8 denial', () => {
    const root = repo();
    expect(edit(root, chain(root, 16, join(root, 'missing/.env')))).toMatchObject({ decision: 'deny', rule: 'G7' });
    symlinkSync(join(root, 'b'), join(root, 'a'));
    symlinkSync(join(root, 'a'), join(root, 'b'));
    expect(edit(root, join(root, 'a'))).toMatchObject({ decision: 'deny', rule: 'G8' });
  });

  it('a link from an innocuous name into backend/data is G1 (physical), a link out of backend/data is G1 (logical)', { meta: { guards: ['R206.4'] } }, () => {
    const root = repo();
    symlinkSync(join(root, DATA, 'x'), join(root, 'notes.txt'));
    expect(edit(root, join(root, 'notes.txt'))).toMatchObject({ decision: 'deny', rule: 'G1' });
    symlinkSync(join(tmp(), 'harmless.txt'), join(root, DATA, 'y'));
    expect(edit(root, join(root, DATA, 'y'))).toMatchObject({ decision: 'deny', rule: 'G1' });
  });

  it('a dangling link inside the repo and unprotected may create its file; one that dangles outside the repo is denied', () => {
    const root = repo();
    symlinkSync(join(root, 'docs/new.md'), join(root, 'inside.md'));
    expect(edit(root, join(root, 'inside.md')).decision).toBe('allow');
    symlinkSync(join(tmp(), 'new.md'), join(root, 'outside.md'));
    expect(edit(root, join(root, 'outside.md'))).toMatchObject({ decision: 'deny', rule: 'G8' });
  });

  it('plain controls: a new file, an existing file, a path outside the repo and .env.example are allowed', () => {
    const root = repo();
    const decide = (p: string) => edit(root, p).decision;
    expect([decide('web/new.ts'), decide(join(root, 'backend/new.ts')), decide(join(tmp(), 'n.md')), decide('.env.example')]).toEqual(['allow', 'allow', 'allow', 'allow']);
  });

  it('inspectPath reports the lexical path and the resolved one separately', () => {
    const root = repo();
    symlinkSync(join(root, DATA), join(root, 'd'));
    expect(inspectPath('d/./x', root, root)).toMatchObject({ logical: join(root, 'd/x'), physical: join(root, DATA, 'x'), unresolved: false });
  });
});

describe('T107 review N8: the real hook with a mocked filesystem', () => {
  afterEach(() => vi.restoreAllMocks());
  const ROOT = repo();
  const mockFs = (map: Record<string, string>) =>
    Object.entries(map).forEach(([path, to]) => symlinkSync(to, path));
  const run = (file: string) => handleEvent(JSON.stringify({ tool_name: 'Write', cwd: ROOT, tool_input: { file_path: file } }), { TUTOR_CONTEXT_HOOK: 'off' });

  it('backend/data/x resolving to /mock/storage/x and .env resolving to /mock/secrets are still denied', { meta: { guards: ['R206.2'] } }, async () => {
    mockFs({ [join(ROOT, DATA, 'x')]: '/mock/storage/x', [join(ROOT, '.env')]: '/mock/secrets' });
    expect((await run('backend/data/x')).stdout).toContain('[G1]');
    expect((await run('.env')).stdout).toContain('[G7]');
  });

  it('a neutral name whose physical target is backend/data is denied on the physical side', { meta: { guards: ['R206.3'] } }, async () => {
    mockFs({ [join(ROOT, 'notes.txt')]: join(ROOT, DATA, 'other') });
    expect((await run('notes.txt')).stdout).toContain('[G1]');
  });
});

describe('T107 review N8: what counts as unresolved', () => {
  afterEach(() => vi.restoreAllMocks());
  afterEach(() => vi.mocked(lstatSync).mockReset());
  it('denies a link that disappears between inspection and readlink', () => {
    const root = repo();
    symlinkSync('target', join(root, 'alias'));
    vi.mocked(readlinkSync).mockImplementationOnce(() => { throw new Error('ENOENT'); });
    expect(edit(root, 'alias').rule).toBe('G8');
  });

  const failing = (code: string) => vi.mocked(lstatSync).mockImplementation((() => { throw Object.assign(new Error(code), { code }); }) as never);

  it('a file used as a directory (ENOTDIR) and a missing parent are plain new paths, not unresolved', () => {
    const root = tmp();
    writeFileSync(join(root, 'file.txt'), 'x');
    expect([inspectPath('file.txt/x', root, root).unresolved, inspectPath('nope/x', root, root).unresolved]).toEqual([false, false]);
  });

  it('any other filesystem error (EACCES) on the way is unresolved, all the way up to the filesystem root', () => {
    failing('EACCES');
    expect(inspectPath('/a/b', '/', '/')).toMatchObject({ physical: '/a/b', unresolved: true });
  });

  it('an unresolvable ancestor keeps a missing leaf unresolved', () => {
    vi.mocked(lstatSync).mockImplementation(((p: string) => {
      throw Object.assign(new Error(p), { code: p === '/a/b' ? 'ENOENT' : 'EACCES' });
    }) as never);
    expect(inspectPath('/a/b', '/', '/').unresolved).toBe(true);
  });

  it('the default root is this repo: a dangling link into it may proceed, one into a temp dir may not', () => {
    const home = tmp();
    symlinkSync(join(import.meta.dirname, '../../docs/not-yet-written.md'), join(home, 'in'));
    symlinkSync(join(tmp(), 'new.md'), join(home, 'out'));
    expect([inspectPath('in', home).unresolved, inspectPath('out', home).unresolved]).toEqual([false, true]);
  });
});
