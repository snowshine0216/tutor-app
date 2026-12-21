// I/O edge of `npm run checks:verify`: plan the diff, load one verify run, verify its receipt, print the report-only verdict.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { argValue, resolveBase } from './check-args';
import { evidenceInputFor, formatEvidenceSummary, validateRunEvidence, type TutorRunInput, type TutorTestRow } from './check-evidence';
import { freshnessProblems, measureModels, type EvaluatePlan } from './check-model';
import { receiptProblems } from './check-receipt';
import { readArtifacts, readReceipt } from './check-run-files';
import { planChecks, type PolicyPlan } from './check-policy';

const parse = <T>(text: string | null): T | undefined => (text === null ? undefined : (JSON.parse(text) as T));

const loadRun = (runDir: string): { run: TutorRunInput; problems: (candidate: string) => string[] } => {
  const art = readArtifacts(runDir);
  const report = parse<TutorRunInput['report']>(art['report.json'] ?? null);
  if (!report) throw new Error(`${runDir}/report.json is missing`);
  const run: TutorRunInput = {
    task: 'local', runId: basename(runDir), commit: report.sha, report,
    tests: parse<TutorTestRow[]>(art['tests.json'] ?? null) ?? [],
    corrections: parse<TutorRunInput['corrections']>(art['corrections.json'] ?? null),
  };
  const id = { runId: run.runId, sha: report.sha, dirty: report.dirty, startedAt: report.startedAt ?? '' };
  return { run, problems: (candidate) => receiptProblems(readReceipt(runDir), id, candidate, art) };
};

const resolveRunDir = (root: string, explicit: string | undefined): string => {
  if (explicit) return resolve(root, explicit);
  const latest = join(root, 'qa', 'runs', 'latest');
  if (!existsSync(latest)) throw new Error('no --run specified and qa/runs/latest does not exist');
  return readFileSync(latest, 'utf8').trim();
};

const readCandidate = (root: string, worktree: boolean) => (path: string): Uint8Array | null => {
  if (worktree) return existsSync(join(root, path)) ? readFileSync(join(root, path)) : null;
  const res = spawnSync('git', ['show', `HEAD:${path}`], { cwd: root });
  return res.status === 0 ? res.stdout : null;
};

const freshnessFor = async (root: string, plan: PolicyPlan, worktree: boolean): Promise<string[]> => {
  const rules = await import(pathToFileURL(join(root, 'qa', 'vendor', 'trust-loop', 'rules.mjs')).href) as { evaluatePlan: EvaluatePlan };
  const models = plan.models ?? {};
  return freshnessProblems(plan.obligations, models, measureModels(models, readCandidate(root, worktree)), rules.evaluatePlan);
};

const runCli = async (): Promise<void> => {
  const args = process.argv.slice(2);
  const choice = resolveBase(args, 'verify');
  if (!choice.ok) { console.error(choice.error); process.exit(2); }
  const root = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).stdout.trim() || process.cwd();
  const plan = planChecks({ root, base: choice.base, worktree: choice.worktree });
  const { run, problems } = loadRun(resolveRunDir(root, argValue(args, '--run')));
  const candidate = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  const freshness = await freshnessFor(root, plan, choice.worktree);
  const verdict = validateRunEvidence(evidenceInputFor(run, candidate, plan, { receiptProblems: problems(candidate), freshness }));
  console.log(args.includes('--json') ? JSON.stringify({ plan, verdict }, null, 2) : formatEvidenceSummary(plan, verdict));
  process.exit(args.includes('--strict') && verdict.state !== 'COMPLETE' ? 1 : 0);
};

const isDirectRun = (): boolean => {
  try { return realpathSync(process.argv[1] ?? '') === fileURLToPath(import.meta.url); } catch { return false; }
};

if (isDirectRun()) await runCli();
