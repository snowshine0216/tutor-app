// CLI for `npm run eval -- understand --mode estimate|replay|live [--from <replies.json>] [--budget <cny>]`.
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
import { loadUnderstandCases } from './cases';
import { understandExitProblems } from './limits';
import { drawnPages } from './pages';
import { replayAll } from './replay';
import { formatUnderstandReport } from './report';
import { runAll } from './runner';
import { estimateUnderstandCny, liveRefusal, understandSpend } from './spend';
import type { UnderstandEvalReport, UnderstandRecording } from './types';

const CASES_FILE = fileURLToPath(new URL('../../../evals/understand/cases.json', import.meta.url));
const DEFAULT_RECORDING = fileURLToPath(new URL('../../../evals/understand/replies.json', import.meta.url));
const git = (...args: string[]) => spawnSync('git', args, { encoding: 'utf8' }).stdout.trim();
const stop = (msg: string): never => { console.error(msg); process.exit(1); };

const parseUnderstandArgs = (argv: readonly string[]) => {
  const { values } = parseArgs({
    args: [...argv], allowPositionals: true,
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
  const dir = reserveRunDir(join(root, 'qa', 'runs'), `${runDirName(new Date().toISOString(), sha)}-eval-understand-${suffix}`);
  writeFileSync(join(dir, file), `${JSON.stringify(data, null, 2)}\n`);
  writeFileSync(join(dir, 'report.md'), `${md}\n`);
  console.log(`${md}\nresults: ${dir}`);
};

const readRecording = (path: string): UnderstandRecording => {
  if (!existsSync(path)) stop(`No recording found at ${path}. Run ALLOW_SPEND=1 npm run eval -- understand --mode live --budget 2 first.`);
  return JSON.parse(readFileSync(path, 'utf8')) as UnderstandRecording;
};

export const replayRecording = async (loaded: ReturnType<typeof loadUnderstandCases>, recording: UnderstandRecording) => {
  const { photo, talks } = await replayAll(loaded.sheets, recording);
  return { photo, cases: talks, problems: understandExitProblems(talks, photo, recording) };
};

const runReplay = async (root: string, loaded: ReturnType<typeof loadUnderstandCases>, from?: string) => {
  const path = from ? fromCaller(from) : DEFAULT_RECORDING;
  const recording = readRecording(path);
  const { photo, cases, problems } = await replayRecording(loaded, recording);
  const sha = git('rev-parse', 'HEAD');
  const report: UnderstandEvalReport = { suite: 'understand', mode: 'replay', sha, dirty: treeStatus().trim() !== '', spentCny: 0, photo, cases, problems };
  writeOutputs(root, 'replay', 'eval.json', report, formatUnderstandReport(cases, photo, { mode: 'replay', spentCny: 0, problems }));
  if (problems.length) stop(`understand eval failed (${problems.length} problem(s))`);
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

const runLive = async (root: string, loaded: ReturnType<typeof loadUnderstandCases>, budgetCny: number, estCny: number, model: string) => {
  const envFileText = approveAndLoadEnv(root, budgetCny, estCny);
  console.log(`live: ${loaded.cases.length} questions, ${loaded.sheets.length} pages (${model}), estimated ¥${estCny.toFixed(2)} (budget ¥${budgetCny})`);
  const pick = pickBrain(loadConfig({ ...parseEnv(envFileText), ...process.env }), DEFAULT_BRAIN.grading);
  if ('missing' in pick) return stop(`${DEFAULT_BRAIN.grading.provider} needs ${pick.missing} in .env`);
  const tracked = understandSpend(pick.provider, budgetCny, DEFAULT_SETTINGS.fxRate, () => new Date());
  const out = await runAll(loaded.sheets, tracked.provider, drawnPages());
  const rec: UnderstandRecording = {
    suite: 'understand', photoModel: pick.provider.model, talkModel: pick.provider.model,
    effort: DEFAULT_BRAIN.grading.effort, sheets: out.sheets,
  };
  const problems = understandExitProblems(out.talks, out.photo, rec);
  writeOutputs(root, 'live', 'replies.json', rec, formatUnderstandReport(out.talks, out.photo, { mode: 'live', spentCny: tracked.spentCny(), problems }));
  if (problems.length) stop(`understand eval failed (${problems.length} problem(s))`);
};

export const runUnderstand = async (argv: readonly string[]) => {
  const a = parseUnderstandArgs(argv);
  const loaded = loadUnderstandCases(CASES_FILE);
  const model = BRAIN_MODELS.find((m) => m.id === DEFAULT_BRAIN.grading.provider)!.model;
  const est = estimateUnderstandCny(loaded, model, DEFAULT_SETTINGS.fxRate, new Date());
  if (a.mode === 'estimate') {
    console.log(`understand estimate: ${loaded.cases.length} questions, ${loaded.sheets.length} pages, ~${est.photoCalls} photo + ${est.talkCalls} talk calls (${est.model}), estimated ¥${est.cny.toFixed(2)}`);
    return;
  }
  const root = git('rev-parse', '--show-toplevel');
  if (a.mode === 'replay') return runReplay(root, loaded, a.from);
  await runLive(root, loaded, a.budgetCny, est.cny, est.model);
};
