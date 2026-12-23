import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { longName, timed, TOO_LARGE } from './bash-budget-fixture';
import { checkout } from './bash-fixture';
import { duringOneCall, once, spend } from './bash-memo';
import { classifyCommand } from './commands';

const times = (n: number, wrap: (inner: string) => string, inner: string): string => (n ? times(n - 1, wrap, wrap(inner)) : inner);
const dollar = (inner: string) => `echo $(${inner})`;
const shell = (inner: string) => `bash -c ${JSON.stringify(inner)}`;
const evaluated = (inner: string) => `eval ${JSON.stringify(inner)}`;
const heredoc = (inner: string) => `bash <<E${inner.length}\n${inner}\nE${inner.length}`;
const REMOVAL = 'rm -rf backend/data';
// One more level than is read, by every way a command can hold another.
const tooDeep = [
  times(5, dollar, REMOVAL), times(9, dollar, REMOVAL), times(5, shell, REMOVAL), times(5, heredoc, REMOVAL),
  times(5, evaluated, REMOVAL), times(4, dollar, `echo \`${REMOVAL}\``),
  heredoc(times(2, dollar, times(2, shell, REMOVAL))),
];

describe('T109 G2: a command too large to follow is refused', () => {
  it('a command nested past what is read is refused', { meta: { guards: ['R252.5'] } }, () => {
    const { root } = checkout();
    for (const cmd of tooDeep) expect.soft(classifyCommand(cmd, root), cmd.slice(0, 80)).toEqual(TOO_LARGE);
    for (const cmd of [times(4, dollar, 'ls dist'), times(4, shell, 'ls dist'), times(4, dollar, 'echo $( )')])
      expect.soft(classifyCommand(cmd, root).decision, cmd).toBe('allow');
    expect(classifyCommand(times(4, dollar, REMOVAL), root)).toMatchObject({ rule: 'G1', reason: expect.stringMatching(/live history/) });
  });

  it('length alone is no reason to refuse, and hides nothing', { timeout: 60_000 }, () => {
    const { root } = checkout();
    const padding = `echo${' '.repeat(100_000)}x`;
    const written = `cat > notes.txt <<'EOF'\n${'an ordinary line of a file\n'.repeat(3400)}EOF`;
    for (const cmd of [padding, written]) expect.soft(timed(cmd, root).decision, cmd.slice(0, 20)).toBe('allow');
    expect(timed(`${padding}; rm -rf backend/data`, root)).toMatchObject({ rule: 'G1', reason: expect.stringMatching(/live history/) });
  });

  // Refused for its length alone, before any of it is read.
  it('a refusal says to split the command', () => {
    expect(classifyCommand(' '.repeat(1_500_001), checkout().root)).toEqual(TOO_LARGE);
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

  // Guard runs inside Stryker too: group counts stay fast even if placings is mutated.
  it('refuses repeated extglob and brace groups and allows short-name controls', {
    meta: { guards: ['R268.1'] }, timeout: 30_000,
  }, () => {
    const { root } = checkout();
    longName(root);
    mkdirSync(join(root, 'dist', 'ab'), { recursive: true });
    // Quote `|` so splitPipelines keeps the extglob in one word reaching matches().
    const refused = [
      `rm -rf long/${'?(a)'.repeat(24)}b*`, `rm -rf long/"${'@(a|aa)'.repeat(24)}"b*`,
      `rm -rf dist/${'!(x)'.repeat(9)}b*`, `rm -rf long/"${'{a,aa}'.repeat(18)}"b*`,
      'rm -rf long/*(a)b*', 'rm -rf long/+(a)b*',
    ];
    for (const cmd of refused) expect.soft(timed(cmd, root), cmd).toEqual(TOO_LARGE);
    for (const cmd of ['rm -rf dist/?(a)b', 'rm -rf dist/"@(a|b)"*', 'rm -rf dist/@(a|b)', 'rm -rf dist/!(x)', 'rm -rf dist/"{a}"*'])
      expect.soft(timed(cmd, root).decision, cmd).toBe('allow');
  });
});
