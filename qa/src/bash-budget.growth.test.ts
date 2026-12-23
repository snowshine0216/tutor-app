// The size cases of the Bash guard's work budget. Left out of mutation (docs/qa/verification.md).
import { describe, expect, it } from 'vitest';
import { bomb, longName, relative, script, timed, TOO_LARGE } from './bash-budget-fixture';
import { checkout, crowdedCheckout } from './bash-fixture';
import { classifyCommand } from './commands';

const crowded = crowdedCheckout();
// A checkout holding one folder of 40 letters, and a removal of the matches of a pattern below it.
const overLongName = (pattern: string) => () => {
  const { root } = checkout();
  longName(root);
  return [root, `rm -rf long/${pattern}`] as const;
};
// Each grows in its own way. Read by name: how to set up the folder, and the command.
const tooLarge: [string, () => readonly [string, string]][] = [
  ['relative cd nested four levels', () => [checkout().root, bomb]],
  ['the same before a removal', () => [checkout().root, `${bomb}; rm -rf backend/data`]],
  ['many different globs over 4096 folders', () =>
    [crowded().root, `rm -rf ${Array.from({ length: 60 }, (_, i) => `many/d${'*'.repeat(i + 1)}`).join(' ')}`]],
  // One match of many stars against a long name backtracks for minutes, inside a single call.
  ['a glob of many stars over a long name', overLongName(`${'*a'.repeat(11)}*b`)],
  ['more stars than half the name', overLongName(`${'*a'.repeat(38)}*b`)],
  ['repeating extended-glob groups over a long name', overLongName(`${'+(a)'.repeat(12)}?b`)],
  ['a repeating group inside another', overLongName('+(+(a))?b')],
  // Each relative `cd` lengthens the folder that every later word is resolved against.
  ['a long chain of relative cd', () => [checkout().root, 'cd a; '.repeat(1666)]],
  ['a thousand removals run from sixteen folders', () => [checkout().root, `${relative}${'rm -rf x; '.repeat(1000)}`]],
  // 50 000 words, each of them resolved as a path. Length alone is cheap: see the controls below.
  ['a command of 100 000 characters', () => [checkout().root, `echo ${'x '.repeat(50_000)}`]],
];

describe('T109 G2: a command too large to follow is refused', () => {
  it.each(tooLarge)('refuses %s', { meta: { guards: ['R252.4'], cases: [
    'T109 G2: a command too large to follow is refused refuses relative cd nested four levels',
    'T109 G2: a command too large to follow is refused refuses the same before a removal',
    'T109 G2: a command too large to follow is refused refuses many different globs over 4096 folders',
    'T109 G2: a command too large to follow is refused refuses a glob of many stars over a long name',
    'T109 G2: a command too large to follow is refused refuses more stars than half the name',
    'T109 G2: a command too large to follow is refused refuses repeating extended-glob groups over a long name',
    'T109 G2: a command too large to follow is refused refuses a repeating group inside another',
    'T109 G2: a command too large to follow is refused refuses a long chain of relative cd',
    'T109 G2: a command too large to follow is refused refuses a thousand removals run from sixteen folders',
    'T109 G2: a command too large to follow is refused refuses a command of 100 000 characters',
  ] }, timeout: 120_000 }, (_, make) => {
    const [root, cmd] = make();
    expect(timed(cmd, root)).toEqual(TOO_LARGE);
  });

  it('ordinary and merely big commands stay allowed', { timeout: 120_000 }, () => {
    const { root } = crowded();
    longName(root);
    for (const cmd of [script, 'echo $(echo $(echo $(echo $(rm -rf dist))))', 'rm -rf many/*', 'rm -rf long/*a*a*', 'rm -rf dist/+(a)?b']) expect.soft(timed(cmd, root).decision, cmd.slice(0, 60)).toBe('allow');
  });

  it('the next call starts with a whole budget', { timeout: 60_000 }, () => {
    const { root } = checkout();
    expect(classifyCommand(bomb, root).rule).toBe('G1');
    expect(classifyCommand(script, root).decision).toBe('allow');
    expect(classifyCommand('rm -rf dist', root).decision).toBe('allow');
  });
});

it('charges repeated large variable expansions before rendering them', {
  meta: { guards: ['R265.3'] }, timeout: 120_000,
}, () => {
  const { root } = checkout();
  const values = Array.from({ length: 128 }, (_, i) => '${A}' + i).join(' ');
  const echo = 'echo "' + '$X'.repeat(50) + '"; ';
  const setup = 'A=' + 'a'.repeat(4000) + '; for X in ' + values + '; do ';
  expect(timed(setup + echo.repeat(1080) + 'done; rm -rf backend', root)).toEqual(TOO_LARGE);
  expect(timed(setup + echo + 'done', root).decision).toBe('allow');
});

it('refuses 34 repeated optional extglob groups over a long name', {
  meta: { guards: ['R268.2'] }, timeout: 120_000,
}, () => {
  const { root } = checkout();
  longName(root);
  expect(timed(`rm -rf long/${'?(a)'.repeat(34)}b*`, root)).toEqual(TOO_LARGE);
});

it('refuses deep literal tails after a wide glob before the hook times out', {
  meta: { guards: ['R270.3'] }, timeout: 120_000,
}, () => {
  const { root } = crowded();
  expect(timed(`rm -rf many/*/${'a/'.repeat(400)}x`, root)).toEqual(TOO_LARGE);
  expect(timed(`rm -rf many/*/${'a/'.repeat(600)}x; rm -rf backend`, root)).toEqual(TOO_LARGE);
  expect(timed('rm -rf many/*', root).decision).toBe('allow');
  expect(timed('rm -rf many/*/sub', root).decision).toBe('allow');
});
