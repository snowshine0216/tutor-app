// CLI for `npm run eval -- long-page --mode estimate|replay|live [--from <replies.json>] [--budget <cny>]`.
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
import { drawnPagesFrom } from '../understand/pages';
import { loadLongPageCases } from './cases';
import { longPageProblems } from './checks';
import { replayAll } from './replay';
import { formatLongPageReport } from './report';
import { runAll } from './runner';
import { estimateLongPageCny, liveRefusal, longPageSpend } from './spend';
import type { LongPageEvalReport, LongPageRecording } from './types';

const CASES_FILE = fileURLToPath(new URL('../../../evals/long-page/cases.json', import.meta.url));
const SCRIPT_FILE = fileURLToPath(new URL('../../../evals/long-page/make-pages.py', import.meta.url));
const DEFAULT_RECORDING = fileURLToPath(new URL('../../../evals/long-page/replies.json', import.meta.url));
const RECORD_CMD = 'ALLOW_SPEND=1 npm run eval -- long-page --mode live --budget 1';
const git = (...args: string[]) => spawnSync('git', args, { encoding: 'utf8' }).stdout.trim();
const stop = (msg: string): never => { console.error(msg); process.exit(1); };

const parseLongPageArgs = (argv: readonly string[]) => {
  const { values } = parseArgs({
    args: [...argv], allowPositionals: true,
    options: { mode: { type: 'string' }, budget: { type: 'string' }, from: { type: 'string' } },
  });
  const mode = (values.mode ?? 'replay') as 'replay' | 'live' | 'estimate';
  if (!['replay', 'live', 'estimate'].includes(mode)) stop(`--mode must be replay, live or estimate (got ${mode})`);
  if (mode === 'live' && values.budget === undefined) stop('a live run needs --budget <yuan>, for example --budget 1');
  const budgetCny = Number(values.budget ?? '1');
  if (!Number.isFinite(budgetCny) || budgetCny <= 0) stop(`--budget must be positive (got ${values.budget})`);
  return { mode, budgetCny, from: values.from };
};

const writeOutputs = (root: string, suffix: string, file: string, data: unknown, md: string) => {
  const sha = git('rev-parse', 'HEAD');
  const dir = reserveRunDir(join(root, 'qa', 'runs'), `${runDirName(new Date().toISOString(), sha)}-eval-long-page-${suffix}`);
  writeFileSync(join(dir, file), `${JSON.stringify(data, null, 2)}\n`);
  writeFileSync(join(dir, 'report.md'), `${md}\n`);
  console.log(`${md}\nresults: ${dir}`);
};

const readRecording = (path: string): LongPageRecording => {
  if (!existsSync(path)) stop(`No recording found at ${path}. Run ${RECORD_CMD} first.`);
  return JSON.parse(readFileSync(path, 'utf8')) as LongPageRecording;
};

export const replayRecording = async (loaded: ReturnType<typeof loadLongPageCases>, recording: LongPageRecording) => {
  const pages = await replayAll(loaded.sheets, recording);
  return { pages, problems: longPageProblems(pages, loaded.sheets.length) };
};

const runReplay = async (root: string, loaded: ReturnType<typeof loadLongPageCases>, from?: string) => {
  const recording = readRecording(from ? fromCaller(from) : DEFAULT_RECORDING);
  const { pages, problems } = await replayRecording(loaded, recording);
  const sha = git('rev-parse', 'HEAD');
  const report: LongPageEvalReport = { suite: 'long-page', mode: 'replay', sha, dirty: treeStatus().trim() !== '', spentCny: 0, pages, problems };
  writeOutputs(root, 'replay', 'eval.json', report, formatLongPageReport(pages, { mode: 'replay', spentCny: 0, problems }));
  if (problems.length) stop(`long-page eval failed (${problems.length} problem(s))`);
};

const approveAndLoadEnv = (root: string, budgetCny: number, estCny: number): string => {
  const approval = liveRefusal({ env: process.env, envFileText: '', estimateCny: estCny, budgetCny });
  if (approval) stop(approval);
  const envFile = join(root, '.env');
  const envFileText = existsSync(envFile) ? readFileSync(envFile, 'utf8') : '';
  const refusal = liveRefusal({ env: process.env, envFileText, estimateCny: estCny, budgetCny });
  if (refusal) stop(refusal);
  return envFileText;
};

const runLive = async (root: string, loaded: ReturnType<typeof loadLongPageCases>, budgetCny: number, estCny: number, model: string) => {
  const envFileText = approveAndLoadEnv(root, budgetCny, estCny);
  console.log(`live: ${loaded.sheets.length} pages, ${loaded.cases.length} questions (${model}), estimated ¥${estCny.toFixed(2)} (budget ¥${budgetCny})`);
  const pick = pickBrain(loadConfig({ ...parseEnv(envFileText), ...process.env }), DEFAULT_BRAIN.grading);
  if ('missing' in pick) return stop(`${DEFAULT_BRAIN.grading.provider} needs ${pick.missing} in .env`);
  const tracked = longPageSpend(pick.provider, budgetCny, DEFAULT_SETTINGS.fxRate, () => new Date());
  const out = await runAll(loaded.sheets, tracked.provider, drawnPagesFrom(SCRIPT_FILE, 'long-page-pages-'));
  const rec: LongPageRecording = { suite: 'long-page', photoModel: pick.provider.model, effort: DEFAULT_BRAIN.grading.effort, sheets: out.sheets };
  const problems = longPageProblems(out.pages, loaded.sheets.length);
  writeOutputs(root, 'live', 'replies.json', rec, formatLongPageReport(out.pages, { mode: 'live', spentCny: tracked.spentCny(), problems }));
  if (problems.length) stop(`long-page eval failed (${problems.length} problem(s))`);
};

export const runLongPage = async (argv: readonly string[]) => {
  const a = parseLongPageArgs(argv);
  const loaded = loadLongPageCases(CASES_FILE);
  const model = BRAIN_MODELS.find((m) => m.id === DEFAULT_BRAIN.grading.provider)!.model;
  const est = estimateLongPageCny(loaded, model, DEFAULT_SETTINGS.fxRate, new Date());
  if (a.mode === 'estimate') {
    console.log(`long-page estimate: ${loaded.cases.length} questions, ${loaded.sheets.length} pages (${est.model}), ~${est.inputTokens} in / ~${est.outputTokens} out tokens, estimated ¥${est.cny.toFixed(4)}`);
    return;
  }
  const root = git('rev-parse', '--show-toplevel');
  if (a.mode === 'replay') return runReplay(root, loaded, a.from);
  await runLive(root, loaded, a.budgetCny, est.cny, est.model);
};
