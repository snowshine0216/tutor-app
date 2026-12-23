import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkout } from './bash-fixture';
import { classifyCommand } from './commands';
import { handleEvent } from './hooks/pretool';

const rule = (cmd: string, cwd?: string) => classifyCommand(cmd, cwd).rule;
const decision = (cmd: string, cwd?: string) => classifyCommand(cmd, cwd).decision;

describe('T109 G2: the parent-folder gaps of the spec', () => {
  it.each([
    'rm -rf backend', 'rm -rf .', 'rm -rf *', 'mv backend /tmp/x', 'find . -delete', 'rsync -a --delete /tmp/e/ backend/',
  ])('denies the spec gap %s', { meta: { guards: ['R252.2'], cases: [
    'T109 G2: the parent-folder gaps of the spec denies the spec gap rm -rf backend',
    'T109 G2: the parent-folder gaps of the spec denies the spec gap rm -rf .',
    'T109 G2: the parent-folder gaps of the spec denies the spec gap rm -rf *',
    'T109 G2: the parent-folder gaps of the spec denies the spec gap mv backend /tmp/x',
    'T109 G2: the parent-folder gaps of the spec denies the spec gap find . -delete',
    'T109 G2: the parent-folder gaps of the spec denies the spec gap rsync -a --delete /tmp/e/ backend/',
  ] } }, (cmd) => expect(rule(cmd, checkout().root)).toBe('G1'));
});

describe('T109 G2: a recursive destroyer aimed at a parent of backend/data', () => {
  it.each([
    'rm -rf ./*', 'rm -r backend', 'rm -R ./backend/', 'rm --recursive --force backend', 'rm backend -rf',
    'rm -fr -- backend', 'rm -rf back*', 'rm -rf {backend,web}', 'rm -rf b?ckend', 'rm -rf alias/', 'sudo rm -rf backend',
    'mv -t /tmp backend', 'mv * /tmp/all/', 'mv . /tmp/x', 'mv backend backend.old', 'find . -name "*.sqlite" -delete',
    'find -L . -type f -exec rm {} \\;', 'find . -exec /bin/rm -rf {} +', 'find . -type f | xargs rm', 'ls | xargs rm -rf',
    'rsync -a --delete-after /tmp/e/ ./', 'rsync -a --remove-source-files backend/ /tmp/x/', 'X=backend; rm -rf "$X"',
    `node -e "require('fs').rmSync('backend', {recursive: true})"`, `python3 -c "import shutil; shutil.rmtree('.')"`,
    "python3 - <<'EOF'\nimport shutil\nshutil.rmtree('backend')\nEOF", 'rm -rf /', '(cd /tmp); rm -rf *',
  ])('denies %s from the checkout', (cmd) => expect(rule(cmd, checkout().root)).toBe('G1'));

  it.each([
    'rm -rf node_modules', 'rm -rf dist', 'rm -rf qa/x', 'rm *.log', 'rm -f *', 'ls backend', 'cat backend/src/a.ts',
    'rm -rf "$TMP"', 'rm -rf $UNSET/backend', 'git worktree remove ../x', 'git clean -fd', 'cd dist && rm -rf *',
    'rm -rf *.log', 'rm -rf */dist', 'mv dist/* /tmp/x', 'mv *.log logs/', 'mv /tmp/a backend/', 'find qa -delete',
    'find . -name "*.log"', 'rsync -a --delete dist/ backend/dist/', 'rsync -a /tmp/e/ backend/', 'find . -name x | xargs cat',
    'ls dist | xargs rm -rf', 'echo "rm -rf *"', 'rm -rf "*"', 'cd ../own && rm -rf *', 'git commit -m "rm -rf ."',
  ])('allows %s from the checkout', (cmd) => expect(decision(cmd, checkout().root)).toBe('allow'));
});

describe('T109 G2: spellings that hide which word is removed', () => {
  it.each([
    'mv backend{,.bak}', 'for d in *; do rm -rf "$d"; done', 'for d in */; do rm -rf "$d"; done',
    'for d in {backend,web}; do rm -rf $d; done', 'rsync -a --delete /tmp/e/ backend/ --exclude data',
    'echo backend | xargs rm -rf', 'B=backend # the server\nrm -rf $B', 'rm -rf "#old" backend', "printf '%s\\n' . | xargs rm -rf",
  ])('denies %s from the checkout', (cmd) => expect(rule(cmd, checkout().root)).toBe('G1'));

  it.each([
    'mv qa/x{,.bak}', 'for d in dist/*; do rm -rf "$d"; done', 'for f in *.log; do rm -f "$f"; done',
    'rsync -a --delete --exclude data dist/ /tmp/e/', 'echo dist node_modules | xargs rm -rf', 'rm -rf dist # keep backend', 'rm -rf node_modules #.',
  ])('allows %s from the checkout', (cmd) => expect(decision(cmd, checkout().root)).toBe('allow'));
});

describe('T109 G2: a parent is judged from where the command stands and what it aims at', () => {
  it('counts the working directory: qa may delete itself but not what is above it', () => {
    const { root } = checkout();
    const qa = join(root, 'qa');
    for (const cmd of ['rm -rf ..', 'rm -rf ../*']) expect(rule(cmd, qa), cmd).toBe('G1');
    for (const cmd of ['rm -rf *', 'rm -rf .', 'rm -rf ../dist']) expect(decision(cmd, qa), cmd).toBe('allow');
    expect(decision('rm -rf *', join(root, 'backend/src'))).toBe('allow');
  });
  it('from outside: the target checkout, or a folder that holds backend/data', () => {
    const { base, root, own } = checkout();
    for (const cmd of [`rm -rf ${root}`, `rm -rf ${base}/*`, `rm -rf ${root}/backend`, `cd ${root} && rm -rf backend`])
      expect(rule(cmd, own), cmd).toBe('G1');
    expect(rule('rm -rf *', base)).toBe('G1');
    for (const cmd of [`rm -rf ${own}`, `rm -rf ${root}/dist`, 'rm -rf .', 'rm -rf *', 'rm -rf backend'])
      expect(decision(cmd, own), cmd).toBe('allow');
  });
  it('with no working directory reported, takes it to be a checkout', () => {
    expect(rule('rm -rf backend')).toBe('G1');
    expect(decision('rm -rf node_modules')).toBe('allow');
  });
  it('holds through the real hook', async () => {
    const { root } = checkout();
    const raw = JSON.stringify({ tool_name: 'Bash', cwd: root, tool_input: { command: 'rm -rf *' } });
    expect((await handleEvent(raw, {})).stdout).toContain('[G1]');
  });
});

it('sees a recursive removal after a leading output redirection', { meta: { guards: ['R263.3'] } }, () => {
  const { root } = checkout();
  for (const cmd of ['2>/dev/null rm -rf backend', '2> /dev/null rm -rf backend', '>"out log" rm -rf backend'])
    expect(rule(cmd, root), cmd).toBe('G1');
  expect(decision('2>/dev/null rm -rf dist', root)).toBe('allow');
});

it('joins backslash-newline line continuations outside single quotes', { meta: { guards: ['R267.1'] } }, () => {
  const { root } = checkout();
  for (const cmd of [
    'rm -rf \\\nbackend',
    'X=backend; rm -rf \\\n$X',
    'X=back\\\nend; rm -rf $X',
    'rm -rf back\\\nend',
    'rm \\\n-rf backend',
    'rm -rf "back\\\nend"',
  ]) expect(rule(cmd, root), cmd).toBe('G1');
  for (const cmd of [
    'rm -rf \\\ndist',
    "echo 'rm -rf \\\nbackend'",
    'echo "rm -rf \\\nbackend"',
    "X=backend; rm -rf \\\n'$X'",
    'X=backend; rm -rf \\\n/tmp/safe',
  ]) expect(decision(cmd, root), cmd).toBe('allow');
});
