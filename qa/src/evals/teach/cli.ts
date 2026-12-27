// CLI for `npm run eval -- teach --mode estimate|dry|replay|live`.
// Replay requires a committed or --from recording; live requires ALLOW_SPEND=1, estimate and --budget.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, parseEnv } from 'node:util';
import { DEFAULT_BRAIN, pickBrain } from '../../../../backend/src/brain/defaults';
import { BRAIN_MODELS } from '../../../../backend/src/brain/registry';
import { loadConfig } from '../../../../backend/src/config';
import { DEFAULT_SETTINGS } from '../../../../backend/src/settings/schema';
import type { TeachKind } from '@tutor/shared';
import { runDirName } from '../../report';
import { treeStatus } from '../../tree-status';
import { liveRefusal } from '../budget';
import { fromCaller } from '../paths';
import { reserveRunDir } from '../run-directory';
import { buildTalks, loadTeachCases } from './cases';
import { projectedTeachUsage } from './current-usage';
import { dryTeachTalks, formatDryTalks } from './dry';
import { estimateTeachCny } from './estimate';
import { gradeReader, readerTotals, recordReader, type ReaderOutcome } from './reader-suite';
import { formatTeachReport, modelReplacements } from './report';
import { replayTeachTalk, runTeachTalkLive, type CaseCacheEntry, type TeachRecordedTalk } from './runner';
import { teachSpend } from './spend';
import { formatRecordedWaits } from './wait-times';
import { CHECK_NAMES, type CheckedTalk, type TeachTalkSpec } from './types';

const CASES_FILE = fileURLToPath(new URL('../../../evals/teach/cases.json', import.meta.url));
const DEFAULT_RECORDING = fileURLToPath(new URL('../../../evals/teach/replies.json', import.meta.url));
const ALL_KINDS: readonly TeachKind[] = ['math_zh', 'math_en', 'english', 'chinese'];
const git = (...args: string[]) => spawnSync('git', args, { encoding: 'utf8' }).stdout.trim();
const stop = (msg: string): never => { console.error(msg); process.exit(1); };

// With few spoken lines one correct refusal is a large share, so one is allowed. From ten lines on it is one in five.
const allowedReplacements = (total: number): number => Math.max(1, Math.floor(total / 5));

export const exitProblems = (checked: readonly CheckedTalk[], expectedTalks: readonly TeachTalkSpec[], reader?: readonly ReaderOutcome[]): string[] => {
  const seenIds = new Set(checked.map((c) => c.transcript.id));
  const missingTalks = expectedTalks.filter((t) => !seenIds.has(t.id)).map((t) => `missing talk: ${t.id}`);
  const seenKinds = new Set(checked.map((c) => c.transcript.kind));
  const missingKinds = ALL_KINDS.filter((k) => !seenKinds.has(k)).map((k) => `missing kind: ${k}`);
  const failed = checked.flatMap((c) =>
    CHECK_NAMES.filter((name) => c.checks[name].status === 'fail').map((name) => `${c.transcript.id} [${name}]`));
  const { replaced, total } = modelReplacements(checked);
  const readerResult = reader && readerTotals(reader);
  return [...missingTalks, ...missingKinds, ...failed,
    ...(replaced > allowedReplacements(total) ? [`too many model replacements (${replaced}/${total}, at most ${allowedReplacements(total)})`] : []),
    ...(readerResult && (readerResult.wrong || readerResult.ruleRead || reader?.length !== 40) ? ['reader corpus failed'] : [])];
};

const parseTeachArgs = (argv: readonly string[]) => {
  const { values } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    options: { mode: { type: 'string' }, budget: { type: 'string' }, from: { type: 'string' } },
  });
  const mode = (values.mode ?? 'replay') as 'replay' | 'live' | 'estimate' | 'dry';
  if (!['replay', 'live', 'estimate', 'dry'].includes(mode)) stop(`--mode must be replay, live, dry or estimate (got ${mode})`);
  const budgetCny = Number(values.budget ?? '2');
  if (!Number.isFinite(budgetCny) || budgetCny <= 0) stop(`--budget must be positive (got ${values.budget})`);
  return { mode, budgetCny, from: values.from };
};

const writeReport = (
  root: string, suffix: string, checked: readonly CheckedTalk[], extra: { file: string; data: unknown },
  metrics: Parameters<typeof formatTeachReport>[1],
) => {
  const sha = git('rev-parse', 'HEAD');
  const dir = reserveRunDir(join(root, 'qa', 'runs'), `${runDirName(new Date().toISOString(), sha)}-eval-teach-${suffix}`);
  const report = formatTeachReport(checked, metrics);
  writeFileSync(join(dir, extra.file), `${JSON.stringify(extra.data, null, 2)}\n`);
  writeFileSync(join(dir, 'report.md'), `${report}\n`);
  console.log(`${report}\nresults: ${dir}`);
};

type TeachRecording = { talks: TeachRecordedTalk[]; reader?: ReaderOutcome[] };
const readRecording = (path: string): TeachRecording => {
  if (!existsSync(path)) stop(`No recording found at ${path}. A live run needs parent approval (ALLOW_SPEND=1) and cap ¥2.`);
  const saved = JSON.parse(readFileSync(path, 'utf8')) as TeachRecording | TeachRecordedTalk[];
  return Array.isArray(saved) ? { talks: saved } : saved;
};

const replayAll = async (talks: readonly TeachTalkSpec[], records: readonly TeachRecordedTalk[]): Promise<CheckedTalk[]> => {
  const byId = new Map(records.map((r) => [r.id, r]));
  return talks.reduce<Promise<CheckedTalk[]>>(async (accP, spec) => {
    const acc = await accP;
    const rec = byId.get(spec.id);
    if (!rec) return stop(`Missing recorded talk: ${spec.id}`);
    const res = await replayTeachTalk(spec, rec, () => new Date());
    if ('error' in res) return stop(`Replay failed for ${res.id}: ${res.error}`);
    return [...acc, res];
  }, Promise.resolve([]));
};

const liveAll = async (talks: readonly TeachTalkSpec[], envFileText: string, budgetCny: number) => {
  const cfg = loadConfig({ ...parseEnv(envFileText), ...process.env });
  const pick = pickBrain(cfg, DEFAULT_BRAIN.practice);
  if ('missing' in pick) return stop(`${DEFAULT_BRAIN.practice.provider} needs ${pick.missing} in .env`);
  const tracked = teachSpend(pick.provider, budgetCny, DEFAULT_SETTINGS.fxRate, () => new Date());
  const caseCache = new Map<string, CaseCacheEntry>();
  const outcomes = await talks.reduce<Promise<{ checked: CheckedTalk[]; recorded: TeachRecordedTalk[] }>>(async (accP, spec) => {
    const acc = await accP;
    const r = await runTeachTalkLive(spec, tracked.provider, DEFAULT_BRAIN.practice.effort, () => new Date(), caseCache);
    return { checked: [...acc.checked, r.checked], recorded: [...acc.recorded, r.recorded] };
  }, Promise.resolve({ checked: [], recorded: [] }));
  const reader = await recordReader(tracked.provider, DEFAULT_BRAIN.practice.effort);
  return { ...outcomes, reader, spentCny: tracked.spentCny(), cutOffCalls: tracked.cutOffCalls() };
};

const runLiveMode = async (root: string, talks: readonly TeachTalkSpec[], casesCount: number, budgetCny: number, estCny: number, model: string) => {
  const approval = liveRefusal({ env: process.env, envFileText: '', estimateCny: estCny, budgetCny });
  if (approval) stop(approval);
  const envFile = join(root, '.env');
  const envFileText = existsSync(envFile) ? readFileSync(envFile, 'utf8') : '';
  console.log(`live: ${casesCount} questions, ${talks.length} talks (${model}), estimated ¥${estCny.toFixed(2)} (budget ¥${budgetCny})`);
  const refusal = liveRefusal({ env: process.env, envFileText, estimateCny: estCny, budgetCny });
  if (refusal) stop(refusal);
  const results = await liveAll(talks, envFileText, budgetCny);
  writeReport(root, 'live', results.checked, { file: 'replies.json', data: { talks: results.recorded, reader: results.reader } }, { recording: results.recorded, reader: results.reader, spentCny: results.spentCny, cutOffCalls: results.cutOffCalls });
  const probs = exitProblems(results.checked, talks, results.reader);
  if (probs.length) stop(`teach eval failed (${probs.length} problem(s))`);
};

const replayReader = async (recorded?: readonly ReaderOutcome[]) => {
  if (!recorded) return stop('Recording is out of date (missing labelled reply reader results).');
  const byReply = new Map(recorded.map((row) => [row.reply, row]));
  const rows = await gradeReader(async (_, reply) => byReply.get(reply)?.said ?? null);
  if (rows.length !== recorded.length || rows.some((row) => row.prompt !== byReply.get(row.reply)?.prompt)) {
    return stop('Recording is out of date (labelled reply reader prompts changed).');
  }
  return rows;
};

const runReplayMode = async (root: string, talks: readonly TeachTalkSpec[], from?: string) => {
  const recording = readRecording(from ? fromCaller(from) : DEFAULT_RECORDING);
  const checked = await replayAll(talks, recording.talks);
  const reader = await replayReader(recording.reader);
  const sha = git('rev-parse', 'HEAD');
  const data = { suite: 'teach', mode: 'replay', sha, dirty: treeStatus().trim() !== '', spentCny: 0, talks: checked, reader };
  writeReport(root, 'replay', checked, { file: 'eval.json', data }, { recording: recording.talks, reader });
  const probs = exitProblems(checked, talks, reader);
  if (probs.length) stop(`teach eval failed (${probs.length} problem(s))`);
};

const runDryMode = async (root: string, talks: readonly TeachTalkSpec[], from?: string) => {
  if (!from) return stop('Dry mode requires --from with recording 1 replies.json.');
  const { checked, reader } = await dryTeachTalks(talks, readRecording(fromCaller(from)).talks);
  const data = { suite: 'teach', mode: 'dry', sha: git('rev-parse', 'HEAD'), dirty: treeStatus().trim() !== '', spentCny: 0, talks: checked, reader };
  console.log(formatDryTalks(checked));
  writeReport(root, 'dry', checked, { file: 'eval.json', data }, { reader });
  const problems = exitProblems(checked, talks, reader);
  if (problems.length) stop(`teach dry run failed (${problems.length} problem(s))`);
};

export const runTeach = async (argv: readonly string[]) => {
  const a = parseTeachArgs(argv);
  const loaded = loadTeachCases(CASES_FILE);
  const talks = buildTalks(loaded);
  const model = BRAIN_MODELS.find((m) => m.id === DEFAULT_BRAIN.practice.provider)!.model;
  const projection = projectedTeachUsage(loaded, talks);
  const est = estimateTeachCny({ cases: loaded.cases.length, talks: talks.length, model, fx: DEFAULT_SETTINGS.fxRate, at: new Date(), projection });
  if (a.mode === 'estimate') {
    console.log(`teach estimate: ${loaded.cases.length} questions, ${talks.length} talks, ~${est.pickCalls} picker + ~${est.planCalls} planner + ~${est.speakCalls} speaker + ~${est.readCalls} reader calls (${est.model}), estimated ¥${est.cny.toFixed(2)} (current prompts, hints and clues, historical retry and output rates)`);
    console.log(`projected tokens: ${projection.plannerInput} planner input, ${projection.hintOutput} added planner output for hint checks, ${projection.speakerInput} speaker input, ${projection.readerInput} reader input, up to ${projection.readerOutput} reader output`);
    if (a.from) console.log(formatRecordedWaits(readRecording(fromCaller(a.from)).talks).join('\n'));
    return;
  }
  const root = git('rev-parse', '--show-toplevel');
  if (a.mode === 'dry') return runDryMode(root, talks, a.from);
  if (a.mode === 'replay') return runReplayMode(root, talks, a.from);
  await runLiveMode(root, talks, loaded.cases.length, a.budgetCny, est.cny, est.model);
};
