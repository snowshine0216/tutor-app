// T109: the slow growth and size tests of the Bash guard run in every `npm test` and never inside Stryker, where
// they made mutants count as killed by a timeout. Both sets are asked of vitest itself, started as each side starts it.
import { execFileSync } from 'node:child_process';
import { globSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const qa = fileURLToPath(new URL('..', import.meta.url));
const root = join(qa, '..');
const vitest = join(dirname(createRequire(import.meta.url).resolve('vitest/package.json')), 'vitest.mjs');
const json = (path: string) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const listed = (cwd: string, ...args: string[]): string[] =>
  JSON.parse(execFileSync(process.execPath, [vitest, 'list', '--filesOnly', '--json', ...args], { cwd, encoding: 'utf8' }))
    .map(({ file }: { file: string }) => file.slice(qa.length)).sort();

describe('T109: the mutation step leaves out the growth tests and nothing else', () => {
  it('npm test runs every growth file, and Stryker runs all the other files', { timeout: 60_000 }, () => {
    const { vitest: { configFile, dir } } = json('qa/stryker.config.json');
    expect(json('qa/package.json').scripts.test).toBe('vitest run');
    expect(configFile).toBe('qa/vitest.mutation.config.ts');
    const growth = globSync('{src,e2e}/**/*.growth.test.ts', { cwd: qa }).sort();
    expect(growth).toEqual(['src/bash-budget.growth.test.ts', 'src/bash-copies.growth.test.ts', 'src/bash-linear.growth.test.ts',
      'src/bash-reach.growth.test.ts', 'src/shell-linear.growth.test.ts']);
    const normal = listed(qa);
    // The vitest runner starts in the checkout's root with these two settings.
    const mutation = listed(root, '--config', configFile, '--dir', dir);
    expect(normal).toEqual(expect.arrayContaining(growth));
    expect(mutation).toEqual(normal.filter(file => !growth.includes(file)));
  });
});
