// What earlier segments leave behind (variables, subshells, findings) is copied or read again by each later one. That
// has to be charged or cheap, so that the answer comes within a second. Left out of mutation (docs/qa/verification.md).
import { describe, expect, it } from 'vitest';
import { checkout, cpuMs } from './bash-fixture';
import { classifyCommand } from './commands';

const many = (count: number, unit: (i: number) => string, by = '; ') => Array.from({ length: count }, (_, i) => unit(i)).join(by);
const assigned = (count: number) => many(count, i => `A${i}=x`);
const SHAPES: [string, string][] = [
  ['12 000 assignments', `${assigned(12_000)}; rm -rf backend`],
  ['one export of 12 000 names', `export ${many(12_000, i => `A${i}=x`, ' ')}; rm -rf backend`],
  ['one read of 12 000 names after as many values', `${assigned(6000)}; read ${many(6000, i => `A${i}`, ' ')}`],
  ['many commands after many assignments', `${assigned(3000)}; ${many(6000, () => 'echo x')}`],
  ['conditional chains after many assignments', `${assigned(1000)}; ${many(4000, i => `true && B${i % 9}=y`)}`],
  ['nested commands after many assignments', `${assigned(2000)}; ${many(2000, i => `echo $(echo ${i})`)}`],
  ['subshells that never close', `${assigned(200)}; ${many(6000, () => '(echo')}`],
  ['groups that never close', `true && cd dist; ${many(8000, () => '{ echo')}`],
  ['a long list of commands', many(20_000, () => 'ls')],
];

describe('T109 G2: state left by earlier commands does not multiply the work', () => {
  it.each(SHAPES)('answers %s within a second', { meta: { guards: ['R260.3'], cases: [
    'T109 G2: state left by earlier commands does not multiply the work answers 12 000 assignments within a second',
    'T109 G2: state left by earlier commands does not multiply the work answers one export of 12 000 names within a second',
    'T109 G2: state left by earlier commands does not multiply the work answers one read of 12 000 names after as many values within a second',
    'T109 G2: state left by earlier commands does not multiply the work answers many commands after many assignments within a second',
    'T109 G2: state left by earlier commands does not multiply the work answers conditional chains after many assignments within a second',
    'T109 G2: state left by earlier commands does not multiply the work answers nested commands after many assignments within a second',
    'T109 G2: state left by earlier commands does not multiply the work answers subshells that never close within a second',
    'T109 G2: state left by earlier commands does not multiply the work answers groups that never close within a second',
    'T109 G2: state left by earlier commands does not multiply the work answers a long list of commands within a second',
  ] }, timeout: 120_000 }, (_, cmd) => {
    const { root } = checkout();
    const from = cpuMs();
    classifyCommand(cmd, root);
    expect(cpuMs() - from, 'CPU milliseconds').toBeLessThan(1000);
  });
});

// A sample of the sweep over long runs of one fragment: what stands before a program is read once, not once per word.
const PREFIXES: [string, string][] = [
  ['assignments', `${'A= '.repeat(90_000)}true`],
  ['wrappers', `${'env '.repeat(25_000)}true`],
  ['wrapper options', `env ${'-x '.repeat(33_000)}true`],
  ['split strings', `env ${'-S "a=" '.repeat(12_000)}true`],
  ['split strings attached to each other', `env ${'-S'.repeat(50_000)}x`],
];

describe('T109 G2: a long run before the program is read once', () => {
  it.each(PREFIXES)('answers %s within a second', { meta: { guards: ['R261.2'], cases: [
    'T109 G2: a long run before the program is read once answers assignments within a second',
    'T109 G2: a long run before the program is read once answers wrappers within a second',
    'T109 G2: a long run before the program is read once answers wrapper options within a second',
    'T109 G2: a long run before the program is read once answers split strings within a second',
    'T109 G2: a long run before the program is read once answers split strings attached to each other within a second',
  ] }, timeout: 120_000 }, (_, cmd) => {
    const { root } = checkout();
    const from = cpuMs();
    classifyCommand(cmd, root);
    expect(cpuMs() - from, 'CPU milliseconds').toBeLessThan(1000);
  });
});
