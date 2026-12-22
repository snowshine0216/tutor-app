import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bareCopy, checkout, giveData, linkData } from './bash-fixture';
import { classifyCommand } from './commands';

const denies = (cwd: string | undefined, ...cmds: string[]) => {
  for (const cmd of cmds) expect.soft(classifyCommand(cmd, cwd).rule, cmd).toBe('G1');
};
const allows = (cwd: string | undefined, ...cmds: string[]) => {
  for (const cmd of cmds) expect.soft(classifyCommand(cmd, cwd).decision, cmd).toBe('allow');
};

describe('T109 G2: another checkout counts only while it holds data', () => {
  const copies = () => {
    const tree = checkout();
    const copy = join(tree.own, 'copy');
    bareCopy(copy);
    return { ...tree, copy };
  };
  const removals = (copy: string, own: string) =>
    [`rm -rf ${copy}`, `rm -rf ${copy}/backend`, `rm -rf ${own}/*`, `mv ${copy} /tmp/x`, `find ${copy} -delete`];

  it('without data it can go, from the checkout or from outside', () => {
    const { root, own, copy } = copies();
    allows(root, ...removals(copy, own));
    allows(own, 'rm -rf copy', 'rm -rf *');
  });
  it('with a data folder it cannot', () => {
    const { root, own, copy } = copies();
    giveData(copy);
    denies(root, ...removals(copy, own));
  });
  it('with linked data it cannot, even when the link leads nowhere', () => {
    const { base, root, own, copy } = copies();
    linkData(copy, join(base, 'gone'));
    denies(root, ...removals(copy, own));
  });
  it('the checkout the command stands in is protected either way', () => {
    const { copy } = copies();
    denies(copy, 'rm -rf .', 'rm -rf backend', 'rm -rf *');
  });
});

describe('T109 G2: wrappers that hid the removal', () => {
  it.each([
    'timeout 5 rm -rf backend/data', 'timeout 5 rm -rf backend', 'timeout -s KILL -k 3 10m rm -rf .',
    'timeout --signal=TERM --preserve-status 5s rm -rf *', 'sudo timeout 5 rm -rf backend', '/usr/bin/timeout 5 rm -r backend',
    'gtimeout 5 find . -delete', "timeout 5 bash -c 'rm -rf backend'",
    "bash -lc 'rm -rf backend/data'", "bash -lc 'rm -rf backend'", "sh -ec 'rm -rf .'", "zsh -fc 'rm -rf *'",
    "bash -cl 'rm -rf backend'", "bash -lc -- 'rm -rf backend'",
    'rm -rf $PWD', 'rm -rf "${PWD}"', 'rm -rf $PWD/backend', 'rm -rf "$PWD"/backend/data', 'D=$PWD; rm -rf $D/backend',
    "cd backend && rm -rf $PWD/data", `bash -c 'rm -rf "$PWD"'`, 'cd qa && rm -rf "$PWD/.."',
    'git mv backend x', 'git mv -f backend /tmp/x', 'git mv backend/data x', 'git mv x backend/data/y', 'git -C backend mv data x',
    'git -C qa mv ../backend x', 'timeout 5 git mv backend x',
  ])('denies %s', (cmd) => denies(checkout().root, cmd));

  it.each([
    'timeout 60 npm test', 'timeout 5 rm -rf dist', "bash -lc 'npm test'", 'bash --norc script.sh', 'echo $PWD', 'echo "${PWD}"',
    'rm -rf "$PWD/dist"', 'PWD=/tmp/x; rm -rf $PWD/y', 'cd "$D" && rm -rf "$PWD"', "rm -rf '$PWD'", 'cd dist && rm -rf $PWD',
    'git mv a b', 'git mv qa/x qa/y', 'git mv backend/database.ts backend/db.ts', 'git -C qa mv x y', 'git log mv backend',
  ])('allows %s', (cmd) => allows(checkout().root, cmd));

  it('$PWD stays unknown when no working directory is reported', () => {
    allows(undefined, 'rm -rf $PWD', 'rm -rf "${PWD}"');
  });
});

describe('T109 G2: git -C moves where git mv reads its paths', () => {
  it('follows relative and absolute folders', () => {
    const { base, root, own } = checkout();
    denies(base, 'git -C co mv backend x', 'git -C co -C qa mv ../backend x');
    denies(own, `git -C ${root} mv backend x`, `git -C /tmp -C ${root} mv backend x`);
    denies(root, 'git --no-pager mv backend x', 'PWD=backend/data; rm -rf $PWD/x');
    allows(root, `git -C ${own} mv backend x`);
  });
});
