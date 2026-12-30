import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { printThenExit } from './print-exit';

const QA = fileURLToPath(new URL('..', import.meta.url));

it('exits only after the whole text is written', () => {
  const seen: string[] = [];
  let finish = () => {};
  printThenExit('report', 1, { write: (text, done) => { seen.push(text); finish = done; } }, (code) => { seen.push(`exit ${code}`); });
  expect(seen).toEqual(['report']);
  finish();
  expect(seen).toEqual(['report', 'exit 1']);
});

it('a report longer than a pipe holds reaches a slow reader complete, with its exit code', () => {
  const script = `import { printThenExit } from ${JSON.stringify(join(QA, 'src/print-exit.ts'))}; printThenExit('x'.repeat(900000) + 'END', 1);`;
  const run = spawnSync('/bin/bash', ['-c', 'set -o pipefail; "$0" --input-type=module -e "$1" | { sleep 0.3; wc -c; }', join(QA, '../node_modules/.bin/tsx'), script], { encoding: 'utf8' });
  expect(run.stdout.trim()).toBe('900003');
  expect(run.status).toBe(1);
});
