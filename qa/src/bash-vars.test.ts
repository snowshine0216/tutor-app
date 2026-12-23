import { describe, expect, it, vi } from 'vitest';
import { checkout } from './bash-fixture';
import { classifyCommand } from './commands';

const rule = (cmd: string, cwd: string) => classifyCommand(cmd, cwd).rule;
const decision = (cmd: string, cwd: string) => classifyCommand(cmd, cwd).decision;

describe('T109 G2: the variable gaps of the spec', () => {
  it.each([
    'X=backend/data; rm -rf $X', 'X=backend; rm -rf $X/data', 'export X=backend/data; rm -rf "${X}"',
    'for d in backend/data; do rm -rf $d; done',
  ])('denies the spec gap %s', { meta: { guards: ['R252.1'], cases: [
    'T109 G2: the variable gaps of the spec denies the spec gap X=backend/data; rm -rf $X',
    'T109 G2: the variable gaps of the spec denies the spec gap X=backend; rm -rf $X/data',
    'T109 G2: the variable gaps of the spec denies the spec gap export X=backend/data; rm -rf "${X}"',
    'T109 G2: the variable gaps of the spec denies the spec gap for d in backend/data; do rm -rf $d; done',
  ] } }, (cmd) => expect(rule(cmd, checkout().root)).toBe('G1'));
});

describe('T109 G2: a literal assignment is carried to later segments', () => {
  it.each([
    'for d in /tmp/a backend/data; do rm -rf "$d"; done',
    'X=/tmp/a; X=backend/data; rm -rf $X', 'A=back; B=${A}end; rm -rf $B/data', "X='back*'; rm -rf $X/data",
    'C="rm -rf"; $C backend/data', 'X=backend/data; echo x > $X/a', 'X=backend; cd $X && rm -rf data',
    "export X=backend/data; bash -c 'rm -rf $X'", 'X=backend/data; eval "rm -rf $X"', 'declare X=backend/data && rm -r $X',
    'X=backend/data; (X=/tmp/a); rm -rf $X', 'X=/tmp/a; if true; then X=backend/data; fi; rm -rf $X',
    'X=backend/data; if false; then X=/tmp/a; fi; rm -rf $X', 'if true; then rm -rf backend/data; fi',
    'for d in a b; do X=backend/data; done; rm -rf $X', 'Y="backend/data"\nrm -rf "$Y"',
    'X=backend/data; echo "it\'s" && rm -rf "$X"',
  ])('denies %s', (cmd) => expect(rule(cmd, checkout().root)).toBe('G1'));

  it.each([
    'rm -rf "$TMP"', 'D=$(mktemp -d); rm -rf $D', 'D=$(mktemp -d); cd "$D" && rm -rf *', "X=backend/data; rm -rf '$X'",
    'X=backend/data; rm -rf \\$X', 'X=backend/data; X=/tmp/a; rm -rf $X', 'X=backend/data; X=$(mktemp); rm -rf $X',
    'X=backend/data; unset X; rm -rf $X', 'X=/tmp; X=backend/data echo hi; rm -rf $X/y', 'X=/tmp/a; (X=backend/data); rm -rf $X',
    'X=${Y:-backend/data}; rm -rf $X', 'for d in dist qa/x; do rm -rf $d; done', 'X=backend/data; echo "rm -rf $X"',
    'X=backend/data; ls $X && cp -r $X /tmp/copy', 'X=backend/data | true; rm -rf $X', 'X=backend/data; echo "a\'b" \'rm -rf $X\'',
  ])('allows %s', (cmd) => expect(decision(cmd, checkout().root)).toBe('allow'));
});

describe('T109 G2: expansion is bounded and fails closed only for writes', () => {
  const grow = `A=x; ${'A=$A$A$A$A$A$A$A$A; '.repeat(5)}`;
  const many = Array.from({ length: 200 }, (_, i) => `f${i}`).join(' ');
  it('denies a write through a value or a loop list too large to expand', () => {
    const { root } = checkout();
    expect(rule(`${grow}rm $A`, root)).toBe('G1');
    expect(rule(`for f in ${many}; do rm $f; done`, root)).toBe('G1');
  });
  it('allows a read through the same', () => {
    const { root } = checkout();
    expect(decision(`${grow}ls $A`, root)).toBe('allow');
    expect(decision(`for f in ${many}; do cat $f; done`, root)).toBe('allow');
  });
});

describe('T109 G2: a leading ~ is the home folder', () => {
  const atHome = (dir: string) => { vi.stubEnv('HOME', dir); return () => { vi.unstubAllEnvs(); }; };
  it('walks ~/x as the real folder, so a harmless command is no longer refused', ({ onTestFinished }) => {
    const { base, root } = checkout();
    onTestFinished(atHome(base));
    expect(decision('cd ~/co && cd ../own && npm ci 2>&1', root)).toBe('allow');
    expect(decision('cd $HOME/co && cd ../own && npm ci 2>&1', root)).toBe('allow');
  });
  it('sees a checkout under home, and leaves ~otheruser and a quoted ~ alone', ({ onTestFinished }) => {
    const { base, own } = checkout();
    onTestFinished(atHome(base));
    for (const cmd of ['rm -rf ~/co', 'rm -rf $HOME/co', 'rm -rf "${HOME}/co"', 'D=~/co; rm -rf $D', 'rm -rf ~'])
      expect(rule(cmd, cmd === 'rm -rf ~' ? `${base}/co` : own), cmd).toBe('G1');
    for (const cmd of ['rm -rf ~otheruser/co', 'rm -rf "~/co"', "rm -rf '$HOME/co'", 'rm -rf ~/own'])
      expect(decision(cmd, own), cmd).toBe('allow');
  });
});

it('resolves a required parameter with a known nonempty value', { meta: { guards: ['R263.4'] } }, () => {
  const { root } = checkout();
  expect(rule('X=backend; rm -rf "${X:?}"', root)).toBe('G1');
  expect(decision('X=dist; rm -rf "${X:?}"', root)).toBe('allow');
  expect(decision("X=backend; rm -rf '${X:?}'", root)).toBe('allow');
});

it('recognizes removal after a leading output descriptor redirect', { meta: { guards: ['R265.1'] } }, () => {
  const { root } = checkout();
  expect(classifyCommand('2>&1 rm -rf backend', root)).toMatchObject({ rule: 'G1', decision: 'deny' });
  expect(classifyCommand('2>&1 echo backend', root).decision).toBe('allow');
});
