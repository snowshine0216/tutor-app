import { describe, expect, it } from 'vitest';
import { checkout, cpuMs } from './bash-fixture';
import { classifyCommand } from './commands';
import { pipedDestroys } from './bash-data';
import { targetsOf } from './bash-targets';
import { extractHeredocs, nestedCommands, parseSegment } from './shell';

// Reading a command must take time in proportion to its length: what the budget does not count, nothing else bounds.
// Each of these took seconds; in proportion they take milliseconds.
const inTime = <T>(run: () => T): T => {
  const from = cpuMs();
  const result = run();
  expect.soft(cpuMs() - from, 'CPU milliseconds').toBeLessThan(2000);
  return result;
};
const run = (unit: string, length = 80_000) => unit.repeat(Math.ceil(length / unit.length));

describe('T109 G2: a long command is read in time in proportion to its length', () => {
  it.each([
    ['spaces', `echo${run(' ')}x`, 'allow'],
    ['tabs and spaces', `echo${run(' \t')}x`, 'allow'],
    ['one long word of closing brackets', `echo x${run(')')}x`, 'allow'],
    ['closing brackets and spaces', `echo${run(' )', 20_000)}x`, 'allow'],
    ['opening brackets', `echo x; ${run('(')}`, 'allow'],
    ['escaped quotes', `echo ${run('\\" ', 40_000)}`, 'allow'],
    ['unclosed calls of open', `echo ${run('open( ', 40_000)}`, 'allow'],
  ])('%s', { timeout: 120_000 }, (_, cmd, decision) => {
    const { root } = checkout();
    expect(inTime(() => classifyCommand(cmd, root)).decision).toBe(decision);
  });

  // Flags are read by several rules and only after the words are charged, so the readers are timed directly.
  it('one long flag', { timeout: 120_000 }, () => {
    expect(inTime(() => targetsOf(parseSegment(`rm -${run('r')}1 dist`)))).toEqual([]);
    expect(inTime(() => nestedCommands(parseSegment(`sh -${run('c')}1 ls`)))).toEqual([]);
  });

  it('heredoc marks that never close, or all on one line', { timeout: 120_000 }, () => {
    expect(inTime(() => extractHeredocs(run('<<E\n', 200_000))).bodies).toEqual([]);
    const many = `${run('<<E ', 80_000)}\n${run('b\nE\n', 80_000)}`;
    expect(inTime(() => extractHeredocs(many)).bodies).toHaveLength(20_000);
  });

  // A path costs its length once for each component, also where only the source of a command names it.
  it('a very deep path', { timeout: 120_000 }, () => {
    const { root } = checkout();
    const moved = `rsync -a --remove-source-files ${run('a/')} /tmp/x`;
    expect(inTime(() => classifyCommand(moved, root))).toMatchObject({ rule: 'G1', reason: expect.stringMatching(/split/i) });
    expect(() => inTime(() => classifyCommand(`rm -rf ${run('a/', 16_000)}`, root))).not.toThrow();
    // Short enough that only the walk up the parent folders makes it too large: without that charge it is allowed,
    // and ten times as long takes over a minute.
    const shorter = `rsync -a --remove-source-files ${run('a/', 15_000)} /tmp/x`;
    expect(classifyCommand(shorter, root)).toMatchObject({ rule: 'G1', reason: expect.stringMatching(/split/i) });
  });

  it('one very long pipeline', { timeout: 120_000 }, () => {
    // The first segment names the data, so the other pipe rule stops at once and the listing rule is what is timed.
    const views = ['cat backend/data', ...Array<string>(40_000).fill('cat x')].map(raw => [parseSegment(raw)]);
    expect(inTime(() => pipedDestroys(views, undefined))).toBe(false);
  });

  it('repeated -c flags', { meta: { guards: ['R269.1'] }, timeout: 120_000 }, () => {
    const { root } = checkout();
    const repeated = '-c '.repeat(60_000);
    expect(inTime(() => classifyCommand(`bash -c true backend/data ${repeated}true`, root)).decision).toBe('allow');
    expect(inTime(() => classifyCommand(`bash ${repeated}"rm -rf backend"`, root)).rule).toBe('G1');
  });
});
