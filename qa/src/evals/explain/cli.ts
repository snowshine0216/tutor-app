// CLI for `npm run eval -- explain --mode estimate|replay|live [--from <replies.json>] [--budget <cny>]`.
// Live mode never reads .env and never makes a call before ALLOW_SPEND=1 and budget checks pass.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, parseEnv } from 'node:util';
import { DEFAULT_BRAIN, pickBrain } from '../../../../backend/src/brain/defaults';
import { BRAIN_MODELS } from '../../../../backend/src/brain/registry';
import { loadConfig } from '../../../../backend/src/config';
import { DEFAULT_SETTINGS } from '../../../../backend/src/settings/schema';
import { runDirName } from '../../report';
import { treeStatus } from '../../tree-status';
import { fromCaller } from '../paths';
import { reserveRunDir } from '../run-directory';
import { acceptedFor, openProblems } from './accepted';
import { loadExplainCases } from './cases';
import { explainExitProblems } from './limits';
import { formatExplainReport } from './report';
import { replaySheet, runSheetLive } from './runner';
import { estimateExplainCny, explainSpend, liveRefusal } from './spend';
import type { CheckedExplainCase, ExplainEvalReport, ExplainRecording, LoadedExplainCases, RecordedSheet } from './types';

const CASES_FILE = fileURLToPath(new URL('../../../evals/explain/cases.json', import.meta.url));
const DEFAULT_RECORDING = fileURLToPath(new URL('../../../evals/explain/replies.json', import.meta.url));
const ACCEPTED = fileURLToPath(new URL('../../../evals/explain/accepted.json', import.meta.url));
const git = (...args: string[]) => spawnSync('git', args, { encoding: 'utf8' }).stdout.trim();
const stop = (msg: string): never => { console.error(msg); process.exit(1); };

const parseExplainArgs = (argv: readonly string[]) => {
  const { values } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    options: { mode: { type: 'string' }, budget: { type: 'string' }, from: { type: 'string' } },
  });
  const mode = (values.mode ?? 'replay') as 'replay' | 'live' | 'estimate';
  if (!['replay', 'live', 'estimate'].includes(mode)) stop(`--mode must be replay, live or estimate (got ${mode})`);
  if (mode === 'live' && values.budget === undefined) stop('a live run needs --budget <yuan>, for example --budget 2');
  const budgetCny = Number(values.budget ?? '2');
  if (!Number.isFinite(budgetCny) || budgetCny <= 0) stop(`--budget must be positive (got ${values.budget})`);
  return { mode, budgetCny, from: values.from };
};

const writeOutputs = (root: string, suffix: string, file: string, data: unknown, md: string) => {
  const sha = git('rev-parse', 'HEAD');
  const dir = reserveRunDir(join(root, 'qa', 'runs'), `${runDirName(new Date().toISOString(), sha)}-eval-explain-${suffix}`);
  writeFileSync(join(dir, file), `${JSON.stringify(data, null, 2)}\n`);
  writeFileSync(join(dir, 'report.md'), `${md}\n`);
  console.log(`${md}\nresults: ${dir}`);
  return dir;
};

const readRecording = (path: string): ExplainRecording => {
  if (!existsSync(path)) stop(`No recording found at ${path}. Run ALLOW_SPEND=1 npm run eval -- explain --mode live --budget 2 first.`);
  return JSON.parse(readFileSync(path, 'utf8')) as ExplainRecording;
};

export const replayAllSheets = async (loaded: LoadedExplainCases, recording: ExplainRecording, now = () => new Date()) => {
  const byId = new Map(recording.sheets.map((s) => [s.id, s]));
  const cases = await loaded.sheets.reduce<Promise<CheckedExplainCase[]>>(async (accP, sheet) => {
    const acc = await accP;
    const saved = byId.get(sheet.id);
    if (!saved) throw new Error(`Missing recorded sheet: ${sheet.id}`);
    const res = await replaySheet(sheet, loaded.notes, saved, now);
    if ('error' in res) throw new Error(`Replay failed for ${sheet.id}: ${res.error}`);
    return [...acc, ...res.checked];
  }, Promise.resolve([]));
  return { cases, problems: explainExitProblems(cases) };
};

const runReplay = async (root: string, loaded: LoadedExplainCases, from?: string) => {
  const path = from ? fromCaller(from) : DEFAULT_RECORDING;
  const { cases, problems: all } = await replayAllSheets(loaded, readRecording(path));
  const ok = acceptedFor(readFileSync(path, 'utf8'), readFileSync(ACCEPTED, 'utf8'));
  const problems = openProblems(all, ok);
  const sha = git('rev-parse', 'HEAD');
  const report: ExplainEvalReport = { suite: 'explain', mode: 'replay', sha, dirty: treeStatus().trim() !== '', spentCny: 0, cases, problems };
  const md = formatExplainReport(cases, { mode: 'replay', spentCny: 0, problems, accepted: all.filter((p) => ok.includes(p)) });
  writeOutputs(root, 'replay', 'eval.json', report, md);
  if (problems.length) stop(`explain eval failed (${problems.length} problem(s))`);
};

const liveAllSheets = (loaded: LoadedExplainCases, provider: ReturnType<typeof explainSpend>['provider']) =>
  loaded.sheets.reduce<Promise<{ sheets: RecordedSheet[]; cases: CheckedExplainCase[] }>>(async (accP, sheet) => {
    const acc = await accP;
    const r = await runSheetLive(sheet, loaded.notes, provider, DEFAULT_BRAIN.practice.effort, () => new Date());
    return { sheets: [...acc.sheets, r.recorded], cases: [...acc.cases, ...r.checked] };
  }, Promise.resolve({ sheets: [], cases: [] }));

const approveAndLoadEnv = (root: string, loaded: LoadedExplainCases, budgetCny: number, estCny: number, model: string): string => {
  // Check approval and budget before touching .env.
  const approval = liveRefusal({ env: process.env, envFileText: '', estimateCny: estCny, budgetCny });
  if (approval) stop(approval);
  const envFile = join(root, '.env');
  const envFileText = existsSync(envFile) ? readFileSync(envFile, 'utf8') : '';
  console.log(`live: ${loaded.cases.length} questions, ${loaded.sheets.length} sheets (${model}), estimated ¥${estCny.toFixed(2)} (budget ¥${budgetCny})`);
  const refusal = liveRefusal({ env: process.env, envFileText, estimateCny: estCny, budgetCny });
  if (refusal) stop(refusal);
  return envFileText;
};

const runLive = async (root: string, loaded: LoadedExplainCases, budgetCny: number, estCny: number, model: string) => {
  const envFileText = approveAndLoadEnv(root, loaded, budgetCny, estCny, model);
  const pick = pickBrain(loadConfig({ ...parseEnv(envFileText), ...process.env }), DEFAULT_BRAIN.practice);
  if ('missing' in pick) return stop(`${DEFAULT_BRAIN.practice.provider} needs ${pick.missing} in .env`);
  const tracked = explainSpend(pick.provider, budgetCny, DEFAULT_SETTINGS.fxRate, () => new Date());
  const out = await liveAllSheets(loaded, tracked.provider);
  const problems = explainExitProblems(out.cases);
  const rec: ExplainRecording = { suite: 'explain', model: pick.provider.model, effort: DEFAULT_BRAIN.practice.effort, sheets: out.sheets };
  const md = formatExplainReport(out.cases, { mode: 'live', spentCny: tracked.spentCny(), problems, cutOffCalls: tracked.cutOffCalls() });
  writeOutputs(root, 'live', 'replies.json', rec, md);
  if (problems.length) stop(`explain eval failed (${problems.length} problem(s))`);
};

export const runExplain = async (argv: readonly string[]) => {
  const a = parseExplainArgs(argv);
  const loaded = loadExplainCases(CASES_FILE);
  const model = BRAIN_MODELS.find((m) => m.id === DEFAULT_BRAIN.practice.provider)!.model;
  const est = estimateExplainCny(loaded, model, DEFAULT_SETTINGS.fxRate, new Date());
  if (a.mode === 'estimate') {
    console.log(`explain estimate: ${loaded.cases.length} questions, ${loaded.sheets.length} sheets, ~${est.pickCalls} picker + ${est.explainCalls} explain calls (${est.model}), estimated ¥${est.cny.toFixed(2)}`);
    console.log(`projected tokens: ${est.pickInput} picker input, ${est.explainInput} explain input`);
    return;
  }
  const root = git('rev-parse', '--show-toplevel');
  if (a.mode === 'replay') return runReplay(root, loaded, a.from);
  await runLive(root, loaded, a.budgetCny, est.cny, est.model);
};
