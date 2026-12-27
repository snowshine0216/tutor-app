// Targeted fault injection complements Stryker's calculator, parser and gate coverage.
// Run only in disposable source copies. A compiler crash or a missing test is never a kill (src/mutants/judge.ts).
// A fifth value names the guard key that must kill the mutation; another failing test of the file then does not count.
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { judgeCarrier, judgeControl, judgeMutant, mutate } from './src/mutants/judge.ts';
import { pooled } from './src/mutants/pool.ts';
import { testRows } from './src/runfiles.ts';

import { READING_MUTANTS } from './src/mutants/reading-cases.ts';

const PARALLEL = 4;
const root = process.cwd();
const vitest = join(root, 'node_modules/vitest/vitest.mjs');
const running = new Set();
let interrupted;
['SIGINT', 'SIGTERM', 'SIGHUP'].forEach(signal => process.on(signal, () => {
  interrupted = signal;
  running.forEach(child => child.kill());
}));

const start = (cwd, test) => new Promise(resolve => {
  const child = spawn(process.execPath, [vitest, 'run', test + '.test.ts', '--reporter=json', '--outputFile=result.json'],
    { cwd, stdio: ['ignore', 'ignore', 'pipe'], timeout: 60000 });
  let stderr = '';
  running.add(child);
  child.stderr.on('data', chunk => { stderr += chunk; });
  child.on('error', error => { stderr += error.message; });
  child.on('close', (status, signal) => {
    running.delete(child);
    resolve({ status, error: status === 0 || status === 1 ? undefined : `${signal ?? 'exit ' + status} ${stderr}` });
  });
});

// One vitest run in its own copy of the workspace sources, so no run can see another's mutation.
const runCopy = async (copy, mutation, mutated) => {
  if (interrupted) throw Error('Interrupted');
  const workspace = mutation.file.split('/')[0];
  const cwd = join(copy, workspace);
  ['src', 'package.json'].forEach(part => cpSync(join(root, workspace, part), join(cwd, part), { recursive: true }));
  if (mutated !== undefined) writeFileSync(join(copy, mutation.file + '.ts'), mutated);
  const ended = await start(cwd, mutation.test);
  const report = join(cwd, 'result.json');
  const json = existsSync(report) ? JSON.parse(readFileSync(report, 'utf8')) : {};
  const detail = (json.testResults ?? []).map(file => file.message).filter(Boolean).join(' ');
  rmSync(copy, { recursive: true, force: true });
  return { ...ended, detail, rows: testRows(json, cwd) };
};

const suiteOf = mutation => mutation.file.split('/')[0] + ' ' + mutation.test;

const main = async dir => {
  const mutations = READING_MUTANTS.map(([file, test, from, to, key]) => ({ file, test, from, to, key }));
  const planned = mutations.map(m => ({ ...m, mutated: mutate(m, readFileSync(join(root, m.file + '.ts'), 'utf8')) }));
  const suites = [...new Map(planned.map(m => [suiteOf(m), m])).values()];
  const controls = new Map(await pooled(suites, PARALLEL, async (m, i) => {
    const run = await runCopy(join(dir, 'control-' + i), m);
    judgeControl(m, run);
    return [suiteOf(m), run];
  }, () => {}));
  planned.forEach(m => judgeCarrier(m, controls.get(suiteOf(m))));
  await pooled(planned, PARALLEL, async (m, i) => {
    const killer = judgeMutant(m, controls.get(suiteOf(m)), await runCopy(join(dir, 'mutant-' + i), m, m.mutated));
    return ['Killed', m.file, m.from, 'by', killer, ...(m.key ? [`[${m.key}]`] : [])];
  }, line => console.log(...line));
};

const dir = mkdtempSync(join(root, 'reading-mutants-'));
try {
  await main(dir);
} catch (error) {
  if (!interrupted) throw error;
  console.error('Interrupted by ' + interrupted);
  process.exitCode = 130;
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
