// I/O edge of `npm run eval:baseline -- qa/runs/<run>/eval.json`: writes one baseline per model × effort into
// qa/evals/baselines/ and, for the synthetic set, the run's recorded replies (so later replays are free). The real
// set's replies stay in qa/runs/: they hold her answers. The parent commits baselines with QA_APPROVED_GATE_CHANGE=1 (S4).
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { baselineFile, baselinesFrom, type EvalFile } from './baseline';
import { BASELINES, fromCaller } from './paths';

const path = process.argv[2] && fromCaller(process.argv[2]);
if (!path) { console.error('usage: npm run eval:baseline -- qa/runs/<run>/eval.json'); process.exit(2); }
const run = JSON.parse(readFileSync(path, 'utf8')) as EvalFile;
const written = (() => {
  try { return baselinesFrom(run); } catch (e) { console.error((e as Error).message); return process.exit(1); }
})();
mkdirSync(BASELINES, { recursive: true });
written.forEach((b) => writeFileSync(join(BASELINES, baselineFile(b)), `${JSON.stringify(b, null, 2)}\n`));
const replies = join(dirname(path), 'replies.json');
if (run.set === 'synthetic' && existsSync(replies)) copyFileSync(replies, join(BASELINES, `${run.suite}-synthetic-replies.json`));
console.log(`wrote ${written.map(baselineFile).join(', ')}${run.set === 'synthetic' ? ' and the synthetic replies' : ''} into qa/evals/baselines/`);
console.log('The parent reviews them and commits with QA_APPROVED_GATE_CHANGE=1.');
