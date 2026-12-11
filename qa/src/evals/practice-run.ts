// I/O edge of `npm run eval -- practice …` (docs/SPEC-qa.md §3, T53). Replay is free: the app's own recorded practice
// and explain calls (read-only, her mistakes are in them: the results stay in qa/runs/, git-ignored), or a live run's
// replies. Live asks the practice model for every skill and explains the synthetic sheets' wrong answers; it needs
// ALLOW_SPEND=1 on the command line and an estimate within --budget, and stops at the budget.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { SKILLS } from '@tutor/shared';
import { loadConfig } from '../../../backend/src/config';
import { pickBrain } from '../../../backend/src/brain/defaults';
import { BRAIN_MODELS } from '../../../backend/src/brain/registry';
import { DEFAULT_SETTINGS } from '../../../backend/src/settings/schema';
import type { BrainProvider, BrainProviderId } from '../../../backend/src/brain/types';
import { runDirName } from '../report';
import { estimateCny, liveRefusal } from './budget';
import { loadSynthetic, openLab } from './cases';
import { freeName } from './plan';
import { fromCaller } from './paths';
import { parsePracticeArgs, type PracticeArgs } from './practice-args';
import { appCases, skillCases, syntheticExplainCases, type UsageMetaRow } from './practice-cases';
import { checkRaw, replayPractice, runPracticeJobs, type PracticeJob, type PracticeRecorded } from './practice-jobs';
import { practiceMarkdown, summarize, type CheckedRun } from './practice-report';
import type { Truth } from './truth';

const git = (...a: string[]) => spawnSync('git', a, { encoding: 'utf8' }).stdout.trim();
const root = git('rev-parse', '--show-toplevel');
const ENV_FILE = join(root, '.env');
const envFileText = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8') : '';
const FX = DEFAULT_SETTINGS.fxRate;
const stop = (msg: string): never => { console.error(msg); process.exit(1); };

type Outcome = { runs: CheckedRun[]; recorded?: PracticeRecorded[]; spentCny: number; notes: string[] };

const replayReal = (a: PracticeArgs): Outcome => {
  const db = openLab(a.data ? fromCaller(a.data) : loadConfig(process.env).dataDir);
  const rows = db.prepare("SELECT id, model, effort, purpose, meta FROM usage WHERE purpose IN ('practice', 'explain') ORDER BY id").all() as UsageMetaRow[];
  db.close();
  const { cases, skipped } = appCases(rows);
  const runs = cases.map((c): CheckedRun => ({ id: c.id, kind: c.kind, model: c.model, effort: c.effort, findings: checkRaw(c, c.raw) }));
  return { runs, spentCny: 0, notes: [`${cases.length} recorded calls of the app${skipped ? `; ${skipped} older calls skipped (logged without their prompt or reply, so the skill is unknown)` : ''}`] };
};

const replayFrom = (a: PracticeArgs): Outcome => {
  if (!a.from) return stop('Replay of the synthetic set needs --from qa/runs/<run>/replies.json (a live practice run writes it).');
  return { runs: replayPractice(JSON.parse(readFileSync(fromCaller(a.from), 'utf8')) as PracticeRecorded[]), spentCny: 0, notes: [] };
};

const liveJobs = (a: PracticeArgs): PracticeJob[] => {
  const skills = a.skills === 'all' ? SKILLS[a.subject] : a.skills;
  const practice = skillCases(a.subject, skills, a.sets).map((c): PracticeJob => ({ id: c.id, kind: 'practice', practice: c.practice }));
  const truths = loadSynthetic().map((c) => c.truth as Truth);
  const explain = a.subject === 'math'
    ? syntheticExplainCases(truths).flatMap((c) => Array.from({ length: a.sets }, (_, k): PracticeJob => ({ id: `${c.id}#${k + 1}`, kind: 'explain', explain: { subject: c.subject, items: c.items } })))
    : [];
  return [...practice, ...explain];
};

const providerOf = (id: BrainProviderId, a: PracticeArgs): BrainProvider => {
  const pick = pickBrain(loadConfig({ ...parseEnv(envFileText), ...process.env }), { provider: id, effort: a.effort ?? 'low' });
  return 'missing' in pick ? stop(`${id} needs ${pick.missing} in .env`) : pick.provider;
};

const live = async (a: PracticeArgs): Promise<Outcome> => {
  const ids = a.providers ?? ['deepseek']; // the practice model by default (DEFAULT_BRAIN.practice)
  const jobs = liveJobs(a);
  const models = BRAIN_MODELS.filter((m) => ids.includes(m.id)).map((m) => m.model);
  const estimate = estimateCny(models.map((model) => ({ model, calls: jobs.length })), { fx: FX, at: new Date() });
  console.log(`live: ${jobs.length} jobs (practice and explain) × ${models.join(', ')}, estimated ¥${estimate.toFixed(2)} (budget ¥${a.budgetCny})`);
  const refusal = liveRefusal({ env: process.env, envFileText, estimateCny: estimate, budgetCny: a.budgetCny });
  if (refusal) stop(refusal);
  const providers = ids.map((id) => providerOf(id, a));
  const pairs = providers.flatMap((p) => jobs.map((job) => ({ job, provider: () => p })));
  const r = await runPracticeJobs(pairs, { effort: a.effort ?? 'low', now: () => new Date(), fx: FX, budgetCny: a.budgetCny });
  return { runs: r.runs, recorded: r.recorded, spentCny: r.spentCny, notes: r.stopped ? [r.stopped] : [] };
};

export const runPractice = async (argv: readonly string[]) => {
  const a = (() => { try { return parsePracticeArgs(argv); } catch (e) { return stop((e as Error).message); } })();
  const sha = git('rev-parse', 'HEAD');
  const at = new Date().toISOString();
  const out = a.mode === 'live' ? await live(a) : a.set === 'real' ? replayReal(a) : replayFrom(a);
  const runs = join(root, 'qa', 'runs');
  const dir = join(runs, freeName(`${runDirName(at, sha)}-eval-practice-${a.set}-${a.mode}`, (n) => existsSync(join(runs, n))));
  mkdirSync(dir, { recursive: true });
  const dirty = git('status', '--porcelain') !== '';
  writeFileSync(join(dir, 'eval.json'), `${JSON.stringify({ suite: 'practice', set: a.set, mode: a.mode, sha, dirty, at, spentCny: out.spentCny, summaries: summarize(out.runs), runs: out.runs, notes: out.notes }, null, 2)}\n`);
  if (out.recorded) writeFileSync(join(dir, 'replies.json'), `${JSON.stringify(out.recorded, null, 2)}\n`);
  const md = practiceMarkdown({ set: a.set, mode: a.mode, sha: sha.slice(0, 7), at, spentCny: out.spentCny, runs: out.runs, notes: out.notes });
  writeFileSync(join(dir, 'report.md'), md);
  console.log(`${md}\nresults: ${dir}`);
};
