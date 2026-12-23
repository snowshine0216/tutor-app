// A wrapper's option may take a value, which is not the program it runs (T109 G2). Strings only: nothing runs.
import { describe, expect, it } from 'vitest';
import { allows, checkout, denies } from './bash-fixture';
import { classifyCommand } from './commands';

const WRAPPED = [
  'nice -n 1', 'nice -n1', 'nice --adjustment=1', 'nice --adjustment 1', 'sudo -u root', 'sudo -uroot', 'sudo --user=root',
  'sudo --user root --', 'sudo -Eu root', 'env -u X', 'env --unset=X', 'env -i -u X Y=1', 'xargs -n 1', 'xargs -I {}',
  'exec -a name', 'time -o log', 'stdbuf -o L', 'stdbuf -oL', 'sudo -u root nice -n 1 timeout -s KILL 5',
];

describe('T109 G2: the program behind a wrapper', () => {
  it('is found past every value an option takes', { meta: { guards: ['R240.2'] } }, () => {
    const { root } = checkout();
    expect(classifyCommand('sudo -u root rm -rf backend', root)).toMatchObject({ rule: 'G1', decision: 'deny' });
    denies(root, ...WRAPPED.map(wrapper => `${wrapper} rm -rf backend`), "env -S 'rm -rf backend'",
      'env -S"rm -rf backend"', "env --split-string='rm -rf backend'", "env -iS 'rm -rf backend'");
  });

  // The table, option by option: a long one may take its value as the next word, a short one inside a cluster.
  it('skips the value of every option in the table', () => {
    const { root } = checkout();
    const long = {
      sudo: ['chdir', 'chroot', 'close-from', 'command-timeout', 'group', 'host', 'other-user', 'prompt', 'role', 'type', 'user'],
      env: ['chdir', 'unset'], nice: ['adjustment'], time: ['format', 'output'], stdbuf: ['error', 'input', 'output'],
      xargs: ['arg-file', 'delimiter', 'max-args', 'max-chars', 'max-procs', 'process-slot-var'], timeout: ['signal', 'kill-after'],
    };
    const short = { sudo: 'CDRTUghprtu', env: 'CPu', xargs: 'EIJLPRSadns', nice: 'n', exec: 'a', time: 'fo', stdbuf: 'eio', gtimeout: 'sk' };
    const then = (name: string) => (name.endsWith('timeout') ? ' 5' : '');
    denies(root, ...Object.entries(long).flatMap(([name, all]) => all.map(option => `${name} --${option} v${then(name)} rm -rf backend`)));
    denies(root, ...Object.entries(short).flatMap(([name, all]) => [...all].map(letter => `${name} -${letter} v${then(name)} rm -rf backend`)));
    denies(root, ...['nohup', 'command', '!', 'nohup -x', 'command -p', '! -x', 'sudo -- X=1', '/usr/bin/sudo -u v'].map(w => `${w} rm -rf backend`));
  });

  it('is judged by every rule', () => {
    const { root } = checkout();
    const rule = (cmd: string) => classifyCommand(cmd, root).rule;
    expect(rule('env -u X git push origin main')).toBe('G3');
    expect(rule('sudo -u root git commit --no-verify -m x')).toBe('G4');
    expect(rule('nice -n 5 npm run test:live')).toBe('G5');
    expect(rule('sudo -u root gh pr merge 5')).toBe('G6');
  });

  it('stays allowed for everyday use', () => {
    const { root } = checkout();
    allows(root, 'sudo -u root ls backend', 'xargs -n 1 echo', 'env -u X npm test', 'nice -n 10 npm run build',
      'sudo -u root rm -rf dist', 'find . -name x | xargs -I {} echo {}', 'env -S "node -v"', 'time -p npm test');
  });
});

it('distinguishes an unset variable named rm from the program rm', { meta: { guards: ['R245.4'] } }, () => {
  const { root } = checkout();
  expect(classifyCommand('env -u rm echo backend/data', root).decision).toBe('allow');
  expect(classifyCommand('env -u rm rm -rf backend', root)).toMatchObject({ rule: 'G1', decision: 'deny' });
});
