// I/O edge of `npm run eval -- worksheets …` (I3, T69): the 知识库 and 学习情况 worksheet options through the app's own
// path. Replay is free (the committed qa/evals/worksheet/replies.json, or --from a live run's replies.json). Live asks
// the practice model; it needs ALLOW_SPEND=1 on the command line and an estimate within --budget, and stops at the budget.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs, parseEnv } from 'node:util';
import { loadConfig } from '../../../backend/src/config';
import { pickBrain } from '../../../backend/src/brain/defaults';
import { BRAIN_MODELS } from '../../../backend/src/brain/registry';
import { DEFAULT_SETTINGS } from '../../../backend/src/settings/schema';
import type { BrainProviderId } from '../../../backend/src/brain/types';
import { runDirName } from '../report';
import { estimateCny, liveRefusal } from './budget';
import { reserveRunDir } from './run-directory';
import { fromCaller } from './paths';
import type { Recorded } from './replies';
import { SHEET_CASES, callsOf } from './worksheet-cases';
import { replaySheets, runSheetCases, type SheetRun } from './worksheet-jobs';
import { treeStatus } from '../tree-status';

const git = (...a: string[]) => spawnSync('git', a, { encoding: 'utf8' }).stdout.trim();
const root = git('rev-parse', '--show-toplevel');
const COMMITTED = join(root, 'qa', 'evals', 'worksheet', 'replies.json');
const envFileText = existsSync(join(root, '.env')) ? readFileSync(join(root, '.env'), 'utf8') : '';
const FX = DEFAULT_SETTINGS.fxRate;
const now = () => new Date();
const stop = (msg: string): never => { console.error(msg); process.exit(1); };

const markdown = (o: { mode: string; sha: string; spentCny: number; runs: SheetRun[]; notes: string[] }) => [
  `# Worksheet eval (${o.mode}) at ${o.sha}`, '', `Spent ¥${o.spentCny.toFixed(4)}. Report-only: findings are not a gate yet.`, '',
  '| Case | Model | Findings |', '|---|---|---|',
  ...o.runs.map((r) => `| ${r.id} | ${r.model}/${r.effort} | ${r.error ? `error: ${r.error}` : r.findings.length ? r.findings.map((f) => `${f.check}: ${f.detail}`).join('<br>') : 'clean'} |`),
  ...(o.notes.length ? ['', ...o.notes.map((n) => `- ${n}`)] : []), '',
].join('\n');

export const runWorksheets = async (argv: readonly string[]) => {
  const { values: v } = parseArgs({ args: [...argv], allowPositionals: true, options: { mode: { type: 'string' }, from: { type: 'string' }, budget: { type: 'string' }, models: { type: 'string' }, effort: { type: 'string' } } });
  const mode = v.mode ?? 'replay';
  const sha = git('rev-parse', 'HEAD');
  const out = mode === 'live' ? await live(v) : await replay(v.from);
  const dir = reserveRunDir(join(root, 'qa', 'runs'), `${runDirName(new Date().toISOString(), sha)}-eval-worksheets-${mode}`);
  writeFileSync(join(dir, 'eval.json'), `${JSON.stringify({ suite: 'worksheets', mode, sha, dirty: treeStatus().trim() !== '', spentCny: out.spentCny, runs: out.runs, notes: out.notes }, null, 2)}\n`);
  if (out.recorded) writeFileSync(join(dir, 'replies.json'), `${JSON.stringify(out.recorded, null, 2)}\n`);
  const md = markdown({ mode, sha: sha.slice(0, 7), spentCny: out.spentCny, runs: out.runs, notes: out.notes });
  writeFileSync(join(dir, 'report.md'), md);
  console.log(`${md}\nresults: ${dir}`);
};

type Out = { runs: SheetRun[]; recorded?: Recorded[]; spentCny: number; notes: string[] };

const replay = async (from?: string): Promise<Out> => {
  const file = from ? fromCaller(from) : COMMITTED;
  if (!existsSync(file)) return stop('No recorded worksheet replies yet: a live run records them (qa/runs/<run>/replies.json).');
  return { runs: await replaySheets(JSON.parse(readFileSync(file, 'utf8')) as Recorded[], SHEET_CASES, now), spentCny: 0, notes: [`replayed ${file.slice(root.length + 1)}`] };
};

const live = async (v: { budget?: string; models?: string; effort?: string }): Promise<Out> => {
  const budgetCny = Number(v.budget ?? '1.5');
  const ids = (v.models ?? 'deepseek').split(',').map((m) => m.trim()) as BrainProviderId[];
  const effort = (v.effort ?? 'low') as 'low';
  const models = BRAIN_MODELS.filter((m) => ids.includes(m.id)).map((m) => m.model);
  const calls = SHEET_CASES.reduce((n, c) => n + callsOf(c), 0);
  const estimate = estimateCny(models.map((model) => ({ model, calls })), { fx: FX, at: new Date() });
  console.log(`live: ${SHEET_CASES.length} cases, at most ${calls} calls × ${models.join(', ')}, estimated ¥${estimate.toFixed(2)} (budget ¥${budgetCny})`);
  const refusal = liveRefusal({ env: process.env, envFileText, estimateCny: estimate, budgetCny });
  if (refusal) stop(refusal);
  const cfg = loadConfig({ ...parseEnv(envFileText), ...process.env });
  const results = [];
  for (const id of ids) { // each model starts from the run's total so far: one budget for the whole run
    const pick = pickBrain(cfg, { provider: id, effort });
    const spentCny: number = results.at(-1)?.spentCny ?? 0;
    if ('missing' in pick) stop(`${id} needs ${pick.missing} in .env`);
    else results.push(await runSheetCases(SHEET_CASES, pick.provider, { effort, now, fx: FX, budgetCny, spentCny }));
  }
  return { runs: results.flatMap((r) => r.runs), recorded: results.flatMap((r) => r.recorded), spentCny: results.at(-1)?.spentCny ?? 0, notes: results.flatMap((r) => (r.stopped ? [r.stopped] : [])) };
};
