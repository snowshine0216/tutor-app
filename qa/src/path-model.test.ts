import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { classifyCommand, classifyStaged, classifyToolUse } from './guard';
import { BASH_DATA_WRITES, BASH_DATA_CONTROLS, DATA_CASES } from './guard-cases';
import { resolveTarget, type CanonicalTarget } from './paths';
import { parseSegment } from './shell';
import { hasRun } from './path-rules';

const tree = () => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'model-')));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const sub = join('backend', 'data', 'subdir');
  mkdirSync(join(root, sub), { recursive: true });
  symlinkSync(sub, join(root, 'link'));
  return root;
};
const edit = (cwd: string, file_path: string) => classifyToolUse({ tool_name: 'Edit', cwd, tool_input: { file_path } }, cwd);

it('follows links before parent traversal', { meta: { guards: ['R219.1'] } }, () => {
  expect(edit(tree(), 'link/../x').rule).toBe('G1');
});

it('allows backend/database.ts', { meta: { guards: ['R220.1'] } }, () => {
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
  const targets = [...generate(root, 3), root + '/link/..', root + '/embedded', root + '/embedded/subdir'];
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

it('denies Bash writes through links and shell expansions', { meta: { guards: ['R225.1'] } }, () => {
  const root = tree();
  expect(edit(root, 'link/../x').rule).toBe('G1');
  for (const command of BASH_DATA_WRITES)
    expect.soft(classifyCommand(command, root).decision, command).toBe('deny');
});

it.each(BASH_DATA_WRITES)('applies G1 to %s', command => {
  expect(classifyCommand(command, tree()).rule).toBe('G1');
});

it.each(BASH_DATA_CONTROLS)('allows ordinary Bash operands and reads for %s', command => {
  expect(classifyCommand(command, tree()).decision).toBe('allow');
});

it('resolves quoted metacharacters literally and applies globs to physical parents', () => {
  const root = tree();
  symlinkSync('backend', join(root, 'alias'));
  for (const name of ['data*', 'data?', 'data[1]', 'data{a,b}', 'data%2a', 'data>', 'data{}']) {
    symlinkSync('link', join(root, name));
    expect(classifyCommand(`rm "${name}/x"`, root).rule).toBe('G1');
  }
  expect(classifyCommand('rm data%2a/x', root).rule).toBe('G1');
  expect(classifyCommand('rm data{}/x', root).rule).toBe('G1');
  expect(classifyCommand('rm alias/dat*', root).rule).toBe('G1');
  expect(classifyCommand('rm ../outside', root + '/link').rule).toBe('G1');
  expect(classifyCommand('rm missing/../x', root).decision).toBe('deny');
});

it('denies generated globs covering either protected component', () => {
  const root = tree();
  for (const path of ['backend/data', 'BACKEND/DATA']) {
    for (const [i, c] of [...path].entries()) {
      if (c === '/') continue;
      const masks = ['*', '?', '[' + c + ']', '{z,' + c + '}'];
      const rules = masks.map(mask => classifyCommand('rm ' + path.slice(0, i) + mask + path.slice(i + 1), root).rule);
      expect(rules).toEqual(masks.map(() => 'G1'));
    }
  }
});

it('fails closed on malformed or excessive expansions', () => {
  const root = tree();
  for (const pattern of ['{open', 'close}', '{a,b}'.repeat(8), '{' + 'x,'.repeat(129) + 'y}', 'd[[:alpha:]]ta'])
    expect(classifyCommand('rm backend/' + pattern, root).rule).toBe('G1');
});

it('keeps brace operands intact when stripping shell groups', () => {
  expect(parseSegment('rm backend/data{,/tmp}').args).toEqual(['backend/data{,/tmp}']);
  expect(parseSegment('{ rm file }').args).toEqual(['file']);
  expect(parseSegment('(rm file))').args).toEqual(['file']);
  expect(parseSegment('rm name }more').args).toEqual(['name', '}more']);
});

it('keeps a literal working directory and resolves absolute outputs independently', () => {
  const root = tree();
  const cwd = join(root, 'dir{a,b}%25');
  mkdirSync(cwd);
  symlinkSync('../link', join(cwd, 'pointer'));
  expect(classifyCommand('rm pointer/x', cwd).rule).toBe('G1');
  expect(classifyCommand('echo x > ../notes', root + '/backend/data').rule).toBe('G1');
  expect(classifyCommand('echo x > /tmp/notes', root + '/backend/data').decision).toBe('allow');
});

it('checks expanded alternatives and literal assignment targets', () => {
  const root = tree();
  symlinkSync('link', join(root, 'x=y'));
  for (const command of ['dd of=link/x', 'rm x=y/x', 'rm {other,link}/x', 'cp -tlink/x src',
    'cp src link/x 12>log', 'rm backend/d[[:alpha:]]ta', 'rm backend/d[0-9]ta'])
    expect(classifyCommand(command, root).rule, command).toBe('G1');
  expect(classifyCommand('rm backend/d[0-9]ta-old', root).decision).toBe('allow');
});
