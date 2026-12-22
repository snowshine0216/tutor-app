// Decisions at the edges of the Bash guard's readers. Each command is only handed to the classifier.
import { describe, expect, it } from 'vitest';
import { LIMIT, expand, SIZE } from './bash-vars';
import { allows, checkout, denies } from './bash-fixture';
import { classifyCommand } from './commands';

const asks = (cwd: string, ...cmds: string[]) => {
  for (const cmd of cmds) expect.soft(classifyCommand(cmd, cwd).decision, cmd).toBe('ask');
};

describe('T109 G2: scopes and quotes', () => {
  it('a bracket inside quotes or a substitution closes no subshell', () => {
    const { root } = checkout();
    const inside = (word: string) => `X=backend/data; (X=/tmp/a; echo ${word}; rm -rf $X)`;
    allows(root, ...["'ab)'", '"ab)"', '"\\")"', '$(ls dist)', '\\)'].map(inside));
  });

  it('leaving a nested subshell restores the values and the folders of the one around it', () => {
    const { root, own } = checkout();
    denies(root, 'X=/tmp/a; (X=backend/data; (true; (true); true); rm -rf $X)');
    denies(root, `(cd ${own}; (true); true); rm -rf *`);
  });

  it('an escaped quote stays itself, and long text without variables is not too large', () => {
    expect(expand('echo \\"$X', { X: ['v'] }).texts).toEqual(['echo \\"v']);
    const long = 'x'.repeat(SIZE + 1);
    expect(expand(long, {})).toEqual({ texts: [long], over: false });
    expect(expand('$X', { X: Array<string>(LIMIT).fill('v') }).over).toBe(false);
  });
});

describe('T109: what the rules read in a command', () => {
  it('git and gh commands that only look are allowed', () => {
    const { root } = checkout();
    allows(root, 'git status backend/data', 'gh pr view 12', 'gh pr list');
    denies(root, 'dd if=/dev/zero of=backend/data/x');
    expect(classifyCommand('git rebase -x "QA_APPROVED_GATE_CHANGE=1 npm test" HEAD~1', root).rule).toBe('G2');
  });

  it('a word such as show makes a message program of git and gh only', () => {
    asks(checkout().root, 'tool show --live');
  });

  it('every package runner can spend and publish', () => {
    const { root } = checkout();
    for (const runner of ['npm', 'npx', 'pnpm', 'yarn']) asks(root, `${runner} test:live`, `${runner} publish`);
  });
});
