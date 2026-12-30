// I/O edge of `npm run eval -- grading …` (docs/SPEC-qa.md §3, Rule 4). Replay is free: recorded replies go through
// today's parse and calculator code. Live costs money: it needs ALLOW_SPEND=1 on the command line and an estimate
// within --budget, prints the estimate first, and stops at the budget. Results go to qa/runs/ (git-ignored).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { loadConfig } from '../../../backend/src/config';
import { pickBrain } from '../../../backend/src/brain/defaults';
import { BRAIN_MODELS } from '../../../backend/src/brain/registry';
import { DEFAULT_SETTINGS } from '../../../backend/src/settings/schema';
import type { BrainProvider } from '../../../backend/src/brain/types';
import { runDirName } from '../report';
import { parseEvalArgs, type EvalArgs } from './args';
import { estimateCny, liveRefusal } from './budget';
import { labReplies, loadSynthetic, openLab, realCases } from './cases';
import { runJobs, type EvalCase, type Job } from './grading';
import { metrics } from './metrics';
import { noiseOf, type EvalFile } from './baseline';
import { evalMarkdown, liveJobs, replayJobs } from './plan';
import { reserveRunDir } from './run-directory';
import { fromCaller, SYNTHETIC_REPLIES } from './paths';
import type { Recorded } from './replies';
import { treeStatus } from '../tree-status';

const git = (...a: string[]) => spawnSync('git', a, { encoding: 'utf8' }).stdout.trim();
const root = git('rev-parse', '--show-toplevel');
const FX = DEFAULT_SETTINGS.fxRate; // ¥ per $, as the Costs page assumes until the parent changes it

const stop = (msg: string): never => { console.error(msg); process.exit(1); };

type Loaded = { cases: EvalCase[]; recorded?: () => { recorded: Recorded[]; incomplete: string[] } };
const load = (a: EvalArgs): Loaded => {
  if (a.set === 'synthetic') return { cases: loadSynthetic() };
  const db = openLab(a.data ? fromCaller(a.data) : loadConfig(process.env).dataDir);
  return { cases: realCases(db), recorded: () => labReplies(db) };
};

const recordedFor = (a: EvalArgs, l: Loaded) => {
  if (a.from) return { recorded: JSON.parse(readFileSync(fromCaller(a.from), 'utf8')) as Recorded[], incomplete: [] };
  if (l.recorded) return l.recorded();
  if (existsSync(SYNTHETIC_REPLIES)) return { recorded: JSON.parse(readFileSync(SYNTHETIC_REPLIES, 'utf8')) as Recorded[], incomplete: [] };
  return stop('No recorded replies for the synthetic set yet: the baseline run (T52) records them. Pass --from qa/runs/<run>/replies.json.');
};

const liveProviders = (a: EvalArgs, envFileText: string): BrainProvider[] => {
  const cfg = loadConfig({ ...parseEnv(envFileText), ...process.env });
  return (a.providers ?? ['qwen', 'deepseek']).map((provider) => {
    const pick = pickBrain(cfg, { provider, effort: a.effort ?? 'low' });
    return 'missing' in pick ? stop(`${provider} needs ${pick.missing} in .env`) : pick.provider;
  });
};

const plan = (a: EvalArgs, l: Loaded): { jobs: Job[]; notes: string[] } => {
  if (a.mode === 'replay') {
    const { recorded, incomplete } = recordedFor(a, l);
    const { jobs, unmatched } = replayJobs(l.cases, recorded, a);
    return { jobs, notes: [...incomplete.map((x) => `not replayable: ${x}`), ...unmatched.map((x) => `no such case in the set: ${x}`)] };
  }
  // The estimate comes first, from the model names alone, so the parent sees the cost before approving it; keys are
  // read only after ALLOW_SPEND and the budget allow the run.
  const models = BRAIN_MODELS.filter((m) => (a.providers ?? ['qwen', 'deepseek']).includes(m.id)).map((m) => m.model);
  const estimate = estimateCny(models.map((model) => ({ model, calls: l.cases.length * a.repeats })), { fx: FX, at: new Date() });
  console.log(`live: ${l.cases.length} cases × ${models.join(', ')} × ${a.repeats} repeats, estimated ¥${estimate.toFixed(2)} (budget ¥${a.budgetCny})`);
  const envFile = join(root, '.env');
  const envFileText = existsSync(envFile) ? readFileSync(envFile, 'utf8') : '';
  const refusal = liveRefusal({ env: process.env, envFileText, estimateCny: estimate, budgetCny: a.budgetCny });
  if (refusal) stop(refusal);
  return { jobs: liveJobs(l.cases, liveProviders(a, envFileText), a.effort ?? 'low', a.repeats), notes: [] };
};

const main = async () => {
  const a = (() => { try { return parseEvalArgs(process.argv.slice(2)); } catch (e) { return stop((e as Error).message); } })();
  const sha = git('rev-parse', 'HEAD');
  const at = new Date().toISOString();
  const loaded = load(a);
  const { jobs, notes } = plan(a, loaded);
  if (!jobs.length) stop([`Nothing to ${a.mode}: no recorded runs match the ${a.set} set.`, ...notes].join('\n'));
  const out = await runJobs(jobs, a.mode === 'live' ? { now: () => new Date(), budgetCny: a.budgetCny, fx: FX } : { now: () => new Date(), replay: true, fx: FX });
  const truths = loaded.cases.map((c) => c.truth);
  const rows = metrics(truths, out.runs);
  const noise = noiseOf(truths, out.runs);
  const bands = noise.filter((x) => x.accuracyRange !== null).map((x) => `${x.model}/${x.effort}: accuracy moves ${((x.accuracyRange ?? 0) * 100).toFixed(1)} points across ${x.repeats} repeats (the noise band)`);
  const allNotes = [...notes, ...bands, ...(out.stopped ? [out.stopped] : [])];
  const runs = join(root, 'qa', 'runs');
  const dir = reserveRunDir(runs, `${runDirName(at, sha)}-eval-${a.suite}-${a.set}-${a.mode}`);
  const spentCny = a.mode === 'live' ? out.spentCny : 0;
  const file: EvalFile = { suite: a.suite, set: a.set, mode: a.mode, sha, dirty: treeStatus().trim() !== '', at, spentCny, metrics: rows, noise, runs: out.runs, notes: allNotes };
  writeFileSync(join(dir, 'eval.json'), `${JSON.stringify(file, null, 2)}\n`);
  if (a.mode === 'live') writeFileSync(join(dir, 'replies.json'), `${JSON.stringify(out.recorded, null, 2)}\n`);
  const md = evalMarkdown({ suite: a.suite, set: a.set, mode: a.mode, sha: sha.slice(0, 7), at, metrics: rows, spentCny, notes: allNotes });
  writeFileSync(join(dir, 'report.md'), md);
  console.log(`${md}\nresults: ${dir}`);
  if (out.stopped) process.exit(1);
};

// `npm run eval -- practice …` has its own arguments and runner (T53).
if (process.argv[2] === 'practice') await import('./practice-run').then((m) => m.runPractice(process.argv.slice(2))).catch((e: Error) => stop(e.message));
else if (process.argv[2] === 'reading') await import('./reading-run').then((m) => m.runReading(process.argv.slice(3))).catch((e: Error) => stop(e.message));
else if (process.argv[2] === 'worksheets') await import('./worksheet-eval').then((m) => m.runWorksheets(process.argv.slice(3))).catch((e: Error) => stop(e.message));
else if (process.argv[2] === 'retrieval') await import('./retrieval-run').then((m) => m.runRetrieval(process.argv.slice(2))).catch((e: Error) => stop(e.message));
else if (process.argv[2] === 'teach') await import('./teach/cli').then((m) => m.runTeach(process.argv.slice(3))).catch((e: Error) => stop(e.message));
else if (process.argv[2] === 'explain') await import('./explain/cli').then((m) => m.runExplain(process.argv.slice(3))).catch((e: Error) => stop(e.message));
else if (process.argv[2] === 'understand') await import('./understand/cli').then((m) => m.runUnderstand(process.argv.slice(3))).catch((e: Error) => stop(e.message));
else if (process.argv[2] === 'long-page') await import('./long-page/cli').then((m) => m.runLongPage(process.argv.slice(3))).catch((e: Error) => stop(e.message));
else await main().catch((e: Error) => stop(e.message));
