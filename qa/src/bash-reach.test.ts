import { mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkout, giveData, linkDataAway } from './bash-fixture';
import { classifyCommand } from './commands';

const denies = (cwd: string, ...cmds: string[]) => {
  for (const cmd of cmds) expect.soft(classifyCommand(cmd, cwd).rule, cmd).toBe('G1');
};
const allows = (cwd: string, ...cmds: string[]) => {
  for (const cmd of cmds) expect.soft(classifyCommand(cmd, cwd).decision, cmd).toBe('allow');
};

describe('T109 G2: what a target really holds', () => {
  it('a folder with backend/data below it, checkout or not', () => {
    const { own } = checkout();
    giveData(join(own, 'p'));
    mkdirSync(join(own, 'q/other/data'), { recursive: true });
    denies(own, 'rm -rf p', 'rm -rf P', 'rm -rf p/backend', 'rm -rf *', 'rm -rf .');
    allows(own, 'rm -rf q', 'rm -rf q/other', 'rm -rf backend', 'rm -rf nothing/*');
  });

  it('a glob skips hidden folders unless it starts with a dot', () => {
    const { own } = checkout();
    giveData(join(own, '.h'));
    allows(own, 'rm -rf *', 'rm -rf *.');
    denies(own, 'rm -rf .h*', 'rm -rf .*');
  });

  it('a link to a checkout, and a backend/data that is itself a link', () => {
    const { base, root, own } = checkout();
    symlinkSync(root, join(own, 'link'));
    denies(own, 'rm -rf link/', 'rm -rf lin*/');
    linkDataAway(root, join(base, 'store/real'));
    denies(root, `rm -rf ${base}/store`);
    allows(root, `rm -rf ${base}/own`);
  });

  it('a checkout is a repository with a backend folder', () => {
    const { own } = checkout();
    mkdirSync(join(own, 'repo/.git'), { recursive: true });
    allows(own, 'rm -rf repo', 'cd repo && rm -rf .');
    mkdirSync(join(own, 'repo/backend'));
    mkdirSync(join(own, 'repo/docs'));
    allows(own, 'rm -rf repo');
    denies(own, 'cd repo && rm -rf .', 'cd repo && rm -rf *');
  });

  // 4097 folders to make and remove: seconds on a busy machine.
  it('too many matches to follow is refused', { timeout: 60_000 }, () => {
    const { own } = checkout();
    for (let i = 0; i <= 4096; i++) mkdirSync(join(own, `many/d${i}`), { recursive: true });
    denies(own, 'rm -rf many/*');
    rmSync(join(own, 'many/d0'), { recursive: true });
    allows(own, 'rm -rf many/*');
  });

  it('an unknown folder leaves a relative target alone and still judges an absolute one', () => {
    const { root, own } = checkout();
    allows(root, 'cd "$D" && rm -rf *', 'rm -rf $D', 'rm -rf `pwd`');
    denies(own, `cd "$D" && rm -rf ${root}/backend`);
  });

  it('a relative working directory counts from the process folder', () => {
    denies('nowhere', 'rm -rf ..');
    allows('nowhere', 'rm -rf x');
  });
});

describe('T109 G2: the guard answers before the hook gives up', () => {
  // The PreToolUse hook is cut off after 15 s, and a hook that is cut off does not block the command.
  it('4096 matches in a checkout that holds data', { meta: { guards: ['R232.3'] }, timeout: 60_000 }, () => {
    const { root } = checkout();
    for (let i = 0; i < 4096; i++) mkdirSync(join(root, `many/d${i}`), { recursive: true });
    for (const [cmd, decision] of [['rm -rf many/*', 'allow'], ['rm -rf many/* backend', 'deny']]) {
      const from = performance.now();
      expect.soft(classifyCommand(cmd, root).decision, cmd).toBe(decision);
      expect.soft(performance.now() - from, `${cmd}: milliseconds`).toBeLessThan(10_000);
    }
  });

  // Fifteen subshells leave 16 possible folders. Absolute ones: relative `cd`s build new paths at every level.
  const sixteen = (root: string) => Array.from({ length: 15 }, (_, i) => `(cd ${root}/${i}); `).join('');
  const nest = (root: string, inner: string, levels: number): string =>
    (levels ? `echo $(${sixteen(root)}${nest(root, inner, levels - 1)})` : inner);
  it('sixteen folders do not multiply the work', { timeout: 120_000 }, () => {
    const { root } = checkout();
    for (let i = 0; i < 4096; i++) mkdirSync(join(root, `many/d${i}`), { recursive: true });
    for (const [name, cmd] of [['nested', `${sixteen(root)}${nest(root, 'rm -rf x', 3)}`], ['one glob', `${sixteen(root)}rm -rf${` ${root}/many/*`.repeat(8)}`]]) {
      const from = performance.now();
      expect.soft(classifyCommand(cmd, root).decision, name).toBe('allow');
      expect.soft(performance.now() - from, `${name}: milliseconds`).toBeLessThan(10_000);
    }
    denies(root, `${sixteen(root)}${nest(root, `rm -rf ${root}/backend/data`, 3)}`);
  });

  it('each nested command is read for itself, in its own folder', () => {
    const { root } = checkout();
    denies(root, 'echo $(ls) $(rm -rf backend/data)', 'echo $(ls); echo $(rm -rf backend/data)',
      'cd qa; echo $(rm -rf data); cd ../backend; echo $(rm -rf data)');
  });

  it('nothing read for one command is remembered for the next', () => {
    const { own } = checkout();
    mkdirSync(join(own, 'p/q'), { recursive: true });
    allows(own, 'rm -rf p', 'rm -rf p*');
    giveData(join(own, 'p'));
    denies(own, 'rm -rf p', 'rm -rf p*');
  });
});

describe('T109 G2: values that cannot be followed, pipes and subshells', () => {
  const grow = `A=x; ${'A=$A$A$A$A$A$A$A$A; '.repeat(5)}`;
  it('every way of writing is refused, and no way of reading', () => {
    const { root } = checkout();
    denies(root, `${grow}cat x > $A`, `${grow}find $A -delete`, `${grow}cp x $A`, `${grow}python3 -c "os.remove('$A')"`);
    allows(root, `${grow}find $A -name y`, `${grow}echo $A`, `${grow}cat x $A`);
  });

  it('a listed parent piped into a removal', () => {
    const { root } = checkout();
    denies(root, 'ls . | xargs mv -t /tmp', 'ls . | xargs rm -fr', 'ls -a | xargs rm -f -r', 'ls | xargs -0 rm -R', 'X=.; ls $X | xargs rm -rf',
      'X=backend/data; ls $X | xargs rm', 'cat x | ls | xargs rm -rf', 'find . | grep y | xargs rm');
    allows(root, 'ls . | xargs rm', 'ls . | xargs rm --verbose', 'ls . | xargs rm -v', 'ls . | xargs cp -t /tmp',
      'ls dist | xargs rm -rf', 'cat . | xargs rm -rf', 'xargs rm -rf | ls .', 'ls . | rm -rf dist', 'sort . | xargs rm -rf');
  });

  it('a subshell keeps both folders, and ~otheruser is a folder of its own', () => {
    const { root, own } = checkout();
    denies(root, `(cd ${own}); rm -rf *`, `( (cd ${own}) ); rm -rf *`, `(cd ${own}) ) ; rm -rf *`,
      `(cd ${own}; (cd backend); ls); rm -rf *`, `echo $(echo $(echo $(echo $(X=.; rm -rf $X))))`);
    allows(root, `(cd ${own} && rm -rf *)`, `cd ${own}; rm -rf *`);
    allows(join(root, 'backend', 'data'), 'cd ~bob && rm -f x');
  });
});

describe('T109 G2: removing a link leaves what it points to', () => {
  const workspaces = () => {
    const tree = checkout();
    mkdirSync(join(tree.root, 'node_modules/@tutor'));
    symlinkSync('../../backend', join(tree.root, 'node_modules/@tutor/backend'));
    symlinkSync(tree.root, join(tree.own, 'link'));
    return tree;
  };
  it('node_modules with its workspace links can go', () => {
    const { root, own } = workspaces();
    allows(root, 'rm -rf node_modules', 'rm -rf node_modules/@tutor', 'rm -rf node_modules/@tutor/*',
      'rm -rf node_modules/@tutor/backend', 'rm -rf alias', 'mv alias /tmp/x');
    allows(own, 'rm -rf link', 'rm -rf lin*', 'rm -rf .');
  });
  it('unless the path goes through the link', () => {
    const { root, own } = workspaces();
    denies(root, 'rm -rf node_modules/@tutor/backend/', 'rm -rf alias/.', 'rsync -a --delete /tmp/e/ alias',
      'cd alias && find . -delete');
    denies(own, 'rm -rf link/', 'rm -rf lin*/', 'cd link && rm -rf .');
  });
});
