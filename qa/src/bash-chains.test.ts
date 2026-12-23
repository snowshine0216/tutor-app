// A chain of `&&` and `||` runs left to right, and the guard must hold every value the shell could have at the end of it
// (T109 G2). The table is checked against real bash, which only ever runs `true`, `false`, `X=n`, `exit` and `echo $X`.
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { allows, checkout, denies } from './bash-fixture';
import { walkCommand, type Judge } from './bash-walk';
import { classifyCommand } from './commands';

const UNITS: ((n: number) => string)[] = [
  () => 'true', () => 'false', n => `X=${n}`, n => `! X=${n}`, n => `{ false || X=${n}; }`, () => 'exit 0',
];
const JOINERS = ['&&', '||'];
const grown = (chains: string[][]) => chains.flatMap(chain =>
  UNITS.flatMap(unit => JOINERS.map(by => [...chain, by, unit(chain.length)])));
const chainsOf = (joiners: number) => Array.from({ length: joiners - 1 }, () => 0)
  .reduce(grown, UNITS.map(unit => [unit(9)]));

// As written, with each neighbouring pair in braces, and inside a group that itself is conditional.
const grouped = (chain: string[], last: string) => {
  const whole = [...chain, last, 'echo $X'].join(' ');
  const pairs = Array.from({ length: (chain.length - 1) / 2 }, (_, i) => 2 * i).map(at =>
    [...chain.slice(0, at), `{ ${chain.slice(at, at + 3).join(' ')}; }`, ...chain.slice(at + 3), last, 'echo $X'].join(' '));
  return chain.length > 3 ? [whole, ...pairs] : [whole, ...pairs, `true && { ${whole}; }`, `false || { ${whole}; }`, `(${chain.join(' ')}) ${last} echo $X`];
};
const TABLE = [2, 3].flatMap(n => chainsOf(n).flatMap(chain => JOINERS.flatMap(last => grouped(chain, last))));

const inBash = (chains: readonly string[]) => {
  const script = chains.map(chain => `(X=0; ${chain}); echo '#'`).join('\n');
  const out = execFileSync('bash', ['--noprofile', '--norc'], { input: script, encoding: 'utf8', env: {}, maxBuffer: 1 << 26 });
  return out.split('#\n').slice(0, chains.length).map(part => part.split('\n').filter(Boolean));
};
const ECHOED: Judge<string> = {
  segment: s => (s.program === 'echo' ? [s.args.join(' ')] : []),
  code: () => [], pipeline: () => [], overflow: () => [], runsShell: () => false, runsCode: () => false,
};
const missed = (chain: string, real: readonly string[]) => {
  const held = walkCommand(`X=0; ${chain}`, '/tmp', ECHOED, '/tmp');
  const lost = real.filter(value => !held.includes(value));
  return lost.length ? [`${chain}  bash: ${lost.join()}  guard: ${held.join()}`] : [];
};

describe('T109 G2: chains of && and || run left to right', () => {
  it('holds every value bash can end with, for all two and three joiner chains', { timeout: 60_000 }, () => {
    const real = inBash(TABLE);
    expect(real.filter(values => values.length).length).toBeGreaterThan(TABLE.length / 3);
    const wrong = TABLE.flatMap((chain, i) => missed(chain, real[i]!));
    expect({ count: wrong.length, first: wrong.slice(0, 6) }).toEqual({ count: 0, first: [] });
  });

  it('keeps what a skipped step leaves once a later `&&` runs after `||`', { meta: { guards: ['R261.1'] } }, () => {
    const { root } = checkout();
    expect(classifyCommand('X=backend/data; true || X=dist && rm -rf "$X"', root)).toMatchObject({ rule: 'G1', decision: 'deny' });
    expect(classifyCommand('cd backend; true || cd /tmp && rm -rf data', root)).toMatchObject({ rule: 'G1', decision: 'deny' });
    denies(root, 'true && { cd backend; true || cd /tmp && rm -rf data; }', 'cd backend; { true || cd /tmp; } && rm -rf data',
      'X=backend/data; true || X=dist || exit 1; rm -rf $X', 'cd backend; false && cd /tmp || rm -rf data',
      'X=/tmp; true && X=backend/data && false && X=/tmp || rm -rf $X', 'X=/tmp; ! X=backend/data; rm -rf $X');
  });

  it('reads a command after `&&` only where the step before it ran', () => {
    const { root } = checkout();
    allows(root, 'cd dist && rm -rf *', 'ls && cd dist && rm -rf *', 'false || true && cd dist && rm -rf *',
      'cd dist || exit 1 && rm -rf *', 'X=backend/data; true && X=/tmp && rm -rf $X', 'true || cd qa && cd dist && rm -rf *');
  });
});

it('keeps the current directory after a pipeline containing cd', { meta: { guards: ['R265.2'] } }, () => {
  const { root } = checkout();
  expect(classifyCommand('cd qa | cat; rm -rf backend', root)).toMatchObject({ rule: 'G1', decision: 'deny' });
  expect(classifyCommand('cd qa | cat; rm -rf dist', root).decision).toBe('allow');
});

it('checks each pipeline command from the incoming directory', { meta: { guards: ['R266.1'] } }, () => {
  const { root } = checkout();
  expect(classifyCommand('cd dist | rm -rf backend', root)).toMatchObject({ rule: 'G1', decision: 'deny' });
  denies(root, 'false && cd dist || exit 1 | cat; rm -rf backend');
  allows(root, 'cd dist | rm -rf dist', 'X=backend/data; X=dist | echo "$X"');
});

it('keeps the parent directory and variables after background commands', { meta: { guards: ['R266.2'] } }, () => {
  const { root } = checkout();
  expect(classifyCommand('cd dist & rm -rf backend', root)).toMatchObject({ rule: 'G1', decision: 'deny' });
  expect(classifyCommand('X=backend/data; X=dist & rm -rf "$X"', root)).toMatchObject({ rule: 'G1', decision: 'deny' });
  denies(root, 'false && cd dist || exit 1 & rm -rf backend');
  allows(root, 'cd dist & rm -rf dist', 'X=dist; X=backend/data & rm -rf "$X"');
});
