// I/O edge of `npm run eval:baseline -- qa/runs/<run>/eval.json`: writes one baseline per model × effort into
// qa/evals/baselines/ and, for the synthetic set, the run's recorded replies (so later replays are free). The real
// set's replies stay in qa/runs/: they hold her answers. The parent commits baselines with QA_APPROVED_GATE_CHANGE=1 (S4).
// T52d: `-- --add-marks qa/runs/<replay>/eval.json --live qa/runs/<live>/eval.json` adds the mark metrics to the
// committed baselines of that set from a replay of the live run they came from; the replay must read as that run did,
// call by call (T57 X3-5). Every baseline is checked before any file is written, so a refusal leaves all of them as
// they were.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { baselineFile, baselinesFrom, marksForAll, type Baseline, type EvalFile } from './baseline';
import { BASELINES, fromCaller } from './paths';

const readEval = (p: string) => JSON.parse(readFileSync(p, 'utf8')) as EvalFile;

const addMarks = (replayPath: string, livePath: string): never => {
  if (!livePath) { console.error('usage: npm run eval:baseline -- --add-marks <replay eval.json> --live <live eval.json>'); process.exit(2); }
  const replay = readEval(replayPath);
  const files = replay.metrics.map((m) => baselineFile({ suite: replay.suite, set: replay.set, model: m.model, effort: m.effort }));
  const updated = (() => {
    try { return marksForAll(files.map((f) => JSON.parse(readFileSync(join(BASELINES, f), 'utf8')) as Baseline), replay, readEval(livePath)); }
    catch (e) { console.error((e as Error).message); return process.exit(1); }
  })();
  updated.forEach((b, k) => writeFileSync(join(BASELINES, files[k]), `${JSON.stringify(b, null, 2)}\n`));
  console.log(`added marks to ${files.join(', ')}; the parent reviews them and commits with QA_APPROVED_GATE_CHANGE=1.`);
  return process.exit(0);
};
if (process.argv[2] === '--add-marks') addMarks(fromCaller(process.argv[3] ?? ''), process.argv[4] === '--live' && process.argv[5] ? fromCaller(process.argv[5]) : '');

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
