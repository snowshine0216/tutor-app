import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkout } from './bash-fixture';
import { duringOneCall, once, spend } from './bash-memo';
import { classifyCommand, type Decision } from './commands';

// The PreToolUse hook is cut off after 15 s, and a hook that is cut off does not block the command.
const QUICK = 10_000;
const timed = (cmd: string, cwd: string): Decision => {
  const from = performance.now();
  const decision = classifyCommand(cmd, cwd);
  expect.soft(performance.now() - from, `${cmd.slice(0, 60)}: milliseconds`).toBeLessThan(QUICK);
  return decision;
};
const manyFolders = () => {
  const { root } = checkout();
  for (let i = 0; i < 4096; i++) mkdirSync(join(root, `many/d${i}`), { recursive: true });
  return root;
};
const longName = (root: string) => mkdirSync(join(root, 'long', 'a'.repeat(40)), { recursive: true });
// A checkout holding one folder of 40 letters, and a removal of the matches of a pattern below it.
const overLongName = (pattern: string) => () => {
  const { root } = checkout();
  longName(root);
  return [root, `rm -rf long/${pattern}`] as const;
};
// Each relative `cd` in a subshell doubles the folders, and each level of `$( )` starts from all of them again.
const relative = '(cd a); (cd b); (cd c); (cd d); ';
const nest = (levels: number, inner: string): string => (levels ? `echo $(${relative}${nest(levels - 1, inner)})` : inner);
const bomb = `${relative}${nest(4, 'rm -rf x')}`;
const TOO_LARGE = { decision: 'deny', rule: 'G1', reason: expect.stringMatching(/split/i) };

const script = [
  'set -e', 'OUT=dist', 'export NODE_ENV=test', 'cd qa && ls', 'cd ..',
  'for f in a b c d e f g h; do echo "$f" >> "$OUT/list.txt"; done',
  "cat > notes.txt <<'EOF'\nrm -rf is only mentioned here\nEOF",
  ...Array.from({ length: 40 }, (_, i) => [
    `cd qa/x`, `LOG=run${i}.log`, `cat "$LOG" | grep -v npm | tail -5`, `rm -f "$OUT/$LOG"`, `cd ../..`,
  ]).flat(),
].join('\n');

// Each grows in its own way. Read by name: how to set up the folder, and the command.
const tooLarge: [string, () => readonly [string, string]][] = [
  ['relative cd nested four levels', () => [checkout().root, bomb]],
  ['the same before a removal', () => [checkout().root, `${bomb}; rm -rf backend/data`]],
  ['many different globs over 4096 folders', () =>
    [manyFolders(), `rm -rf ${Array.from({ length: 60 }, (_, i) => `many/d${'*'.repeat(i + 1)}`).join(' ')}`]],
  // One match of many stars against a long name backtracks for minutes, inside a single call.
  ['a glob of many stars over a long name', overLongName(`${'*a'.repeat(11)}*b`)],
  ['more stars than half the name', overLongName(`${'*a'.repeat(38)}*b`)],
  ['repeating extended-glob groups over a long name', overLongName(`${'+(a)'.repeat(12)}?b`)],
  ['a repeating group inside another', overLongName('+(+(a))?b')],
  // Each relative `cd` lengthens the folder that every later word is resolved against.
  ['a long chain of relative cd', () => [checkout().root, 'cd a; '.repeat(1666)]],
  ['a thousand removals run from sixteen folders', () => [checkout().root, `${relative}${'rm -rf x; '.repeat(1000)}`]],
  // Some of the shell-reading patterns are quadratic in the length of the text, so length alone costs units.
  ['a command of 100 000 characters', () => [checkout().root, `echo${' '.repeat(100_000)}x`]],
];

describe('T109 G2: a command too large to follow is refused', () => {
  it.each(tooLarge)('refuses %s', { meta: { guards: ['R232.4'], cases: [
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
    const root = manyFolders();
    longName(root);
    const sixteen = Array.from({ length: 15 }, (_, i) => `(cd ${root}/${i}); `).join('');
    const absolute = (levels: number): string => (levels ? `echo $(${sixteen}${absolute(levels - 1)})` : 'rm -rf x');
    for (const cmd of [script, 'echo $(echo $(echo $(echo $(rm -rf dist))))', 'rm -rf many/*', 'rm -rf long/*a*a*', 'rm -rf dist/+(a)?b', `${sixteen}rm -rf${` ${root}/many/*`.repeat(8)}`,
      `${sixteen}${absolute(3)}`]) expect.soft(timed(cmd, root).decision, cmd.slice(0, 60)).toBe('allow');
  });

  it('the next call starts with a whole budget', { timeout: 60_000 }, () => {
    const { root } = checkout();
    expect(classifyCommand(bomb, root).rule).toBe('G1');
    expect(classifyCommand(script, root).decision).toBe('allow');
    expect(classifyCommand('rm -rf dist', root).decision).toBe('allow');
  });

  it('a broad catch cannot swallow a spent budget', () => {
    const swallowing = () => {
      try { spend(Infinity); } catch { /* what a catch with a default value would do */ }
      return 'allowed';
    };
    expect(duringOneCall(swallowing, 'refused')).toBe('refused');
    expect(duringOneCall(() => 'allowed', 'refused')).toBe('allowed');
    // Only a spent budget is turned into a refusal, and outside a call nothing is counted or remembered.
    expect(() => duringOneCall(() => { throw new Error('other'); }, 'refused')).toThrow('other');
    expect(() => spend(Infinity)).not.toThrow();
    expect([once('key', () => 1), once('key', () => 2)]).toEqual([1, 2]);
  });
});
