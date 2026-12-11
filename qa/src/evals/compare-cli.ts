// I/O edge of `npm run eval:compare -- qa/runs/<run>/eval.json`: the run against the committed baselines of its set,
// under the parent's gates (qa/src/evals/gates.ts). Exit 1 on any failure; warnings only print.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compareRun, type Baseline, type EvalFile } from './baseline';
import { GATES } from './gates';
import { BASELINES, fromCaller } from './paths';

const path = process.argv[2] && fromCaller(process.argv[2]);
if (!path) { console.error('usage: npm run eval:compare -- qa/runs/<run>/eval.json'); process.exit(2); }
const run = JSON.parse(readFileSync(path, 'utf8')) as EvalFile;
const baselines = existsSync(BASELINES)
  ? readdirSync(BASELINES).filter((f) => f.endsWith('.json') && !f.endsWith('-replies.json')).map((f) => JSON.parse(readFileSync(join(BASELINES, f), 'utf8')) as Baseline)
  : [];
const r = compareRun(run, baselines, GATES);
r.warnings.forEach((w) => console.log(`warning: ${w}`));
r.failures.forEach((f) => console.log(`FAIL: ${f}`));
console.log(r.ok ? `eval:compare PASS (${run.set} set, ${run.metrics.length} model × effort)` : 'eval:compare FAIL');
process.exit(r.ok ? 0 : 1);
