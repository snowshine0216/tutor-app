// The slow cases of bash-reach.test.ts: thousands of folders or matches. Left out of mutation (docs/qa/verification.md).
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { allows, checkout, crowdedCheckout, cpuMs, denies, expectQuick } from './bash-fixture';
import { classifyCommand } from './commands';

describe('T109 G2: what a target really holds', () => {
  // 4097 folders to make and remove: seconds on a busy machine.
  it('too many matches to follow is refused', { timeout: 60_000 }, () => {
    const { own } = checkout();
    for (let i = 0; i <= 4096; i++) mkdirSync(join(own, `many/d${i}`), { recursive: true });
    denies(own, 'rm -rf many/*');
    rmSync(join(own, 'many/d0'), { recursive: true });
    allows(own, 'rm -rf many/*');
  });
});

describe('T109 G2: the guard answers before the hook gives up', () => {
  // A hook that is cut off does not block the command.
  const crowded = crowdedCheckout();
  it('4096 matches in a checkout that holds data', { meta: { guards: ['R232.3'] }, timeout: 60_000 }, () => {
    const { root } = crowded();
    for (const [cmd, decision] of [['rm -rf many/*', 'allow'], ['rm -rf many/* backend', 'deny']]) {
      const from = cpuMs();
      expect.soft(classifyCommand(cmd, root).decision, cmd).toBe(decision);
      expectQuick(from, cmd!);
    }
  });

  // Fifteen subshells leave 16 possible folders. Absolute ones: relative `cd`s build new paths at every level.
  const sixteen = (root: string) => Array.from({ length: 15 }, (_, i) => `(cd ${root}/${i}); `).join('');
  const nest = (root: string, inner: string, levels: number): string =>
    (levels ? `echo $(${sixteen(root)}${nest(root, inner, levels - 1)})` : inner);
  it('sixteen folders do not multiply the work', { timeout: 120_000 }, () => {
    const { root } = crowded();
    for (const [name, cmd] of [['nested', `${sixteen(root)}${nest(root, 'rm -rf x', 1)}`], ['one glob', `${sixteen(root)}rm -rf${` ${root}/many/*`.repeat(8)}`]]) {
      const from = cpuMs();
      expect.soft(classifyCommand(cmd, root).decision, name).toBe('allow');
      expectQuick(from, name!);
    }
    denies(root, `${sixteen(root)}${nest(root, `rm -rf ${root}/backend/data`, 1)}`);
  });
});
