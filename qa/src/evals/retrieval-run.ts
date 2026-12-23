// I/O edge of `npm run eval -- retrieval` (F08). Free by default: the keyword search (information only) and a replay
// of the picks committed as qa/evals/retrieval/replies.json, which must be there and meet the bar.
// The parent's real notes are in qa/evals/private/ (git-ignored): ids and counts only, never their text.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { DEFAULT_BRAIN, pickBrain } from '../../../backend/src/brain/defaults';
import { loadConfig } from '../../../backend/src/config';
import { runDirName } from '../report';
import { strayReplies } from '../retrieval-proof';
import { treeStatus } from '../tree-status';
import { fromCaller } from './paths';
import { barGaps, scoreSet, setSchema, summaryLine } from './retrieval';
import { parseRetrievalArgs, type RetrievalArgs } from './retrieval-args';
import { failures, promptsOf, type Prompts, type Recording } from './retrieval-gate';
import { LONG_NOTE, longNotePrompt, type Loaded, type PickRecord } from './retrieval-jobs';
import { runLive } from './retrieval-live';
import { probeFailures } from './retrieval-probes';
import { replayPicks } from './retrieval-replay';
import { resultLines, type Result } from './retrieval-score';
import { reserveRunDir } from './run-directory';

const evals = (path: string) => fileURLToPath(new URL('../../evals/' + path, import.meta.url));
const MADE = evals('retrieval/cases.json');
const PRIVATE = evals('private/retrieval/cases.json');
const RECORDED = evals('retrieval/replies.json');

const readJson = <T>(what: string, path: string, parse: (value: unknown) => T): T => {
  try {
    return parse(JSON.parse(readFileSync(path, 'utf8')));
  } catch {
    throw new Error(`cannot read the ${what}`); // parser messages quote the file
  }
};

const load = (name: Loaded['name'], path: string): Loaded =>
  ({ name, set: readJson(`${name} cases`, path, (v) => setSchema.parse(v)) });
const loadSets = (madePath: string, privatePath: string) =>
  [load('made-up', madePath), ...(existsSync(privatePath) ? [load('private', privatePath)] : [])];
const loadRecords = (path: string) =>
  (existsSync(path) ? readJson('recorded picks', path, (v) => v as PickRecord[]) : undefined);

const keyword = ({ name, set }: Loaded) => {
  const [skill, noSkill] = [scoreSet(set, true), scoreSet(set, false)];
  const gaps = barGaps(skill);
  const lines = [summaryLine(`${name} keyword search`, skill), summaryLine(`${name} keyword search without skill names`, noSkill),
    ...(gaps.length ? [`note: the ${name} keyword search is below the bar: ${gaps.join('; ')}`] : [])];
  return { skill, noSkill, lines };
};

// Without a recording there is nothing to gate on: only a named case set, which has none, may run like that.
// The committed recording must have its hashes; a live run being replayed with --from may predate them.
const hashesBeside = async (recording: string, required: boolean): Promise<Recording> => {
  const path = join(dirname(recording), 'prompts.json');
  const prompts = existsSync(path) ? readJson('prompt hashes', path, (v) => v as Prompts) : undefined;
  return { path, required, prompts, longNote: await longNotePrompt() };
};

const replayed = async (sets: readonly Loaded[], records: PickRecord[] | undefined, path: string | null, required: boolean) => {
  if (path === null) return { passed: true, results: [] as Result[], lines: ['named case set, no recording: the keyword scores are information only'] };
  if (!records?.some((r) => r.set === 'made-up')) return { passed: false, results: [] as Result[], lines: [`FAIL made-up: no recorded picks in ${path}`] };
  const results = await replayPicks(sets, records);
  const made = results.filter((r) => r.set === 'made-up');
  const unused = required ? strayReplies(sets[0].set, records).map((r) => `${r.case} (repeat ${r.repeat})`) : [];
  const failed = [...failures(made, await hashesBeside(path, required)),
    ...(unused.length ? [`FAIL made-up: recorded picks no case uses: ${unused.join(', ')}`] : []), ...await probeFailures()];
  return { passed: !failed.length, results, lines: [...results.flatMap(resultLines), ...failed] };
};

export const retrievalReport = async (
  madePath = MADE, privatePath = PRIVATE, recordedPath: string | null = RECORDED, privateRecordedPath?: string,
) => {
  const sets = loadSets(madePath, privatePath);
  const [made, real] = [keyword(sets[0]), sets[1] && keyword(sets[1])];
  const own = recordedPath === null ? undefined : loadRecords(recordedPath);
  const picks = await replayed(sets, own && [...own, ...(privateRecordedPath ? loadRecords(privateRecordedPath) ?? [] : [])], recordedPath, !privateRecordedPath);
  return {
    passed: picks.passed, results: picks.results,
    made: { skill: made.skill, noSkill: made.noSkill },
    private: real ? { skill: real.skill, noSkill: real.noSkill } : 'skipped' as const,
    lines: [...made.lines, ...(real?.lines ?? ['private: skipped (no private cases file)']), ...picks.lines],
  };
};

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();

// A file the parent names must exist; only the default private file may be absent.
const paths = (a: RetrievalArgs) => {
  const privatePath = a.privateCases ? fromCaller(a.privateCases) : PRIVATE;
  if (a.privateCases && !existsSync(privatePath)) throw new Error('cannot read the private cases');
  return { madePath: a.cases ? fromCaller(a.cases) : MADE, privatePath };
};

/** The committed recording belongs to the committed made-up set; `--cases` names another set, which has none. */
export const recordingFor = ({ cases }: RetrievalArgs): string | null => (cases ? null : RECORDED);

const offline = async (a: RetrievalArgs) => {
  const { madePath, privatePath } = paths(a);
  if (!a.from) return { mode: 'scripted' as const, spentCny: 0, ...await retrievalReport(madePath, privatePath, recordingFor(a)) };
  const from = fromCaller(a.from);
  if (!existsSync(from)) throw new Error('cannot read the recorded picks');
  const report = await retrievalReport(madePath, privatePath, from, join(dirname(from), 'private-replies.json'));
  return { mode: 'replay' as const, spentCny: 0, ...report };
};

const live = async (a: RetrievalArgs) => {
  const { madePath, privatePath } = paths(a);
  const envFile = join(git('rev-parse', '--show-toplevel'), '.env');
  const envFileText = existsSync(envFile) ? readFileSync(envFile, 'utf8') : '';
  const provider = () => {
    const pick = pickBrain(loadConfig({ ...parseEnv(envFileText), ...process.env }), DEFAULT_BRAIN.practice);
    if ('missing' in pick) throw new Error(`${DEFAULT_BRAIN.practice.provider} needs ${pick.missing} in .env`);
    return pick.provider;
  };
  const run = await runLive(loadSets(madePath, privatePath), a, { env: process.env, envFileText, provider, log: console.log, now: () => new Date() });
  const lines = [...run.results.flatMap(resultLines), ...(run.stopped ? [run.stopped] : []), `spent ¥${run.spentCny.toFixed(4)}`];
  return { mode: 'live' as const, ...run, passed: !run.stopped, lines };
};

// Made-up replies may be committed; private ones stay in their own file under the git-ignored qa/runs/.
const save = async (dir: string, records: readonly PickRecord[]) => {
  const write = (file: string, set: PickRecord['set']) =>
    writeFileSync(join(dir, file), JSON.stringify(records.filter((r) => r.set === set), null, 2) + '\n');
  write('replies.json', 'made-up');
  write('private-replies.json', 'private');
  const prompts = { ...promptsOf(records), [LONG_NOTE]: await longNotePrompt() };
  writeFileSync(join(dir, 'prompts.json'), JSON.stringify(prompts, null, 2) + '\n');
};

export const runRetrieval = async (argv: readonly string[]) => {
  const a = parseRetrievalArgs(argv);
  const root = git('rev-parse', '--show-toplevel');
  const sha = git('rev-parse', 'HEAD');
  const out = a.mode === 'live' ? await live(a) : await offline(a);
  const { lines, records, ...result } = { records: undefined as PickRecord[] | undefined, ...out };
  const dir = reserveRunDir(join(root, 'qa/runs'), runDirName(new Date().toISOString(), sha) + '-eval-retrieval');
  const file = { suite: 'retrieval', sha, dirty: treeStatus().trim() !== '', ...result };
  writeFileSync(join(dir, 'eval.json'), JSON.stringify(file, null, 2) + '\n');
  if (records) await save(dir, records);
  console.log([...lines, `results: ${dir}`].join('\n'));
  if (!result.passed) process.exitCode = 1;
};
