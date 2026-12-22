import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { classifyCommand, classifyStaged, classifyToolUse } from './guard';
import { DATA_CASES } from './guard-cases';
import { resolveTarget, type CanonicalTarget } from './paths';
import { hasRun } from './path-rules';

const tree = () => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'model-')));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const sub = join('backend', 'data', 'sub');
  mkdirSync(join(root, sub), { recursive: true });
  symlinkSync(sub, join(root, 'link'));
  return root;
};
const edit = (cwd: string, file_path: string) => classifyToolUse({ tool_name: 'Edit', cwd, tool_input: { file_path } }, cwd);

it('follows links before parent traversal', () => {
  expect(edit(tree(), 'link/../x').rule).toBe('G1');
});

it('allows backend/database.ts', () => {
  expect(edit(tree(), 'backend/database.ts').decision).toBe('allow');
});

it.each(DATA_CASES)('matches data components across guards for %s', (path, protectedPath) => {
  const staged = classifyStaged({ paths: [path], added: [], removed: [], deleted: [] }, false);
  expect(staged.map(f => f.rule)).toEqual(protectedPath ? ['S2'] : []);
  expect(edit(tree(), path).rule).toBe(protectedPath ? 'G1' : undefined);
  expect(classifyCommand('rm ' + path).rule).toBe(protectedPath ? 'G1' : undefined);
});

it('requires the resolver brand', () => {
  // @ts-expect-error A structural copy lacks the private brand.
  const forged: CanonicalTarget = { logical: '/', physical: '/', unresolved: false };
  expect(resolveTarget('/', '/')).toEqual(forged);
});

it('fails closed after missing components and loops', () => {
  const root = tree();
  symlinkSync('loop', join(root, 'loop'));
  expect(edit(root, 'loop').rule).toBe('G8');
  expect(edit(root, 'missing/../notes').rule).toBe('G8');
  expect(edit(root, 'missing/../backend/data/x').decision).toBe('deny');
  expect(edit(root, 'missing/child').decision).toBe('allow');
});

const generate = (root: string, depth: number): string[] => {
  if (!depth) return [root];
  const child = join(root, 'dir');
  mkdirSync(child);
  symlinkSync('dir', join(root, 'relative'));
  symlinkSync(child, join(root, 'absolute'));
  const rest = generate(child, depth - 1);
  return [root, ...rest, ...['relative', 'absolute'].flatMap(link =>
    rest.map(path => path.replace(child, join(root, link))))];
};

it('agrees with native realpath for generated targets and missing tails', () => {
  const root = tree();
  symlinkSync('link/..', join(root, 'embedded'));
  const targets = [...generate(root, 3), root + '/link/..', root + '/embedded', root + '/embedded/sub'];
  for (const path of targets.flatMap(p => [p, p + '//.', p + '/..'])) {
    const expected = realpathSync.native(path);
    expect(resolveTarget(path, root, root)).toMatchObject({ physical: expected, unresolved: false });
    expect(resolveTarget(path + '/new/leaf', root, root)).toMatchObject({
      physical: join(expected, 'new/leaf'), unresolved: false,
    });
  }
});

it('matches mixed case runs with empty separators and dot components', () => {
  expect(hasRun('/Backend//./DATA', ['BACKEND', 'Data'])).toBe(true);
  expect(classifyCommand('rm backend/database.ts').decision).toBe('allow');
  expect(classifyCommand('rm ./Data/x', '/tmp/Backend').rule).toBe('G1');
});

it('keeps quoted Bash filenames intact and checks embedded write paths', () => {
  expect(classifyCommand('rm "backend/data archive"').decision).toBe('allow');
  expect(classifyCommand('rm "backend/data,old"').decision).toBe('allow');
  expect(classifyCommand('dd if=/tmp/input of=backend/data/x').rule).toBe('G1');
  expect(classifyCommand("python -c \"open('backend/data','w')\"").rule).toBe('G1');
  expect(classifyCommand('rm /tmp/x', '/repo/backend/data').rule).toBe('G1');
});

it('distinguishes environment names and non-writing tools', () => {
  const root = tree();
  expect(edit(root, '.environment').decision).toBe('allow');
  expect(classifyToolUse({ tool_name: 'Read', tool_input: { file_path: '.env' } }, root).decision).toBe('allow');
  expect(classifyToolUse({ tool_name: 'Write' }, root + '/backend/data').decision).toBe('allow');
});

it('walks relative bases and link expansions containing parent components', () => {
  const root = tree();
  symlinkSync('link/..', join(root, 'via'));
  const expected = realpathSync.native(root + '/link/..');
  expect(resolveTarget('..', root + '/link', root).physical).toBe(expected);
  expect(resolveTarget('via', root, root).physical).toBe(expected);
  expect(resolveTarget('file', 'src').physical).toBe(join(realpathSync.native('.'), 'src/file'));
  expect(resolveTarget('missing/.././child', root, root).unresolved).toBe(true);
});

it('denies dangling links when the repository root cannot be resolved', () => {
  const root = tree();
  symlinkSync('loop', join(root, 'loop'));
  symlinkSync('loop/missing', join(root, 'alias'));
  expect(resolveTarget('alias', root, root + '/loop').unresolved).toBe(true);
});

it('rejects a dangling destination exactly one level above the root', () => {
  const root = tree();
  symlinkSync('missing', join(root, 'alias'));
  expect(resolveTarget('alias', root, join(root, 'missing', 'repo')).unresolved).toBe(true);
  expect(resolveTarget('alias', root, root + '/absent/../missing').unresolved).toBe(true);
});

it('allows harmless assignments and protects writes from the data directory', () => {
  expect(classifyCommand('dd if=input of=output').decision).toBe('allow');
  expect(classifyCommand('rm ../outside', '/repo/backend/data').rule).toBe('G1');
});
