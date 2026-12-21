// I/O edge of `npm run checks:verify`: plan the diff, load one verify run, verify its receipt, print the report-only verdict.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { argValue, resolveBase } from './check-args';
import { evidenceInputFor, formatEvidenceSummary, validateRunEvidence } from './check-evidence';
import { containedModelFiles } from './check-contain';
import { freshnessProblems, measureModels, type EvaluatePlan } from './check-model';
import { deepDemands, type AdapterView, type Demand } from './check-witness';
import { loadRun } from './check-load';
import { planChecks, type PolicyPlan } from './check-policy';

const resolveRunDir = (root: string, explicit: string | undefined): string => {
  if (explicit) return resolve(root, explicit);
  const latest = join(root, 'qa', 'runs', 'latest');
  if (!existsSync(latest)) throw new Error('no --run specified and qa/runs/latest does not exist');
  return readFileSync(latest, 'utf8').trim();
};

const candidateAdapter = (root: string): AdapterView => {
  const res = spawnSync('git', ['show', 'HEAD:.trust-loop/adapter.json'], { cwd: root, encoding: 'utf8' });
  return (res.status === 0 ? JSON.parse(res.stdout) : { capabilities: [] }) as AdapterView;
};

const vendor = async <T>(root: string, file: string): Promise<T> =>
  await import(pathToFileURL(join(root, 'qa', 'vendor', 'trust-loop', file)).href) as T;

const freshnessFor = async (root: string, plan: PolicyPlan): Promise<string[]> => {
  const { evaluatePlan } = await vendor<{ evaluatePlan: EvaluatePlan }>(root, 'rules.mjs');
  const models = plan.models ?? {};
  const files = containedModelFiles(root, models);
  return [...files.problems, ...freshnessProblems(plan.obligations, models, measureModels(models, files.read), evaluatePlan)];
};

const demandsFor = async (root: string, plan: PolicyPlan): Promise<Demand[]> => {
  const { BOUNDARY_CLASSES } = await vendor<{ BOUNDARY_CLASSES: Record<string, string[]> }>(root, 'adapter.mjs');
  return deepDemands(candidateAdapter(root), plan, BOUNDARY_CLASSES);
};

const uncommittedPaths = (root: string): string[] =>
  spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).stdout.split('\n').filter(Boolean);

const runCli = async (): Promise<void> => {
  const args = process.argv.slice(2);
  const choice = resolveBase(args, 'verify');
  if (!choice.ok) { console.error(choice.error); process.exit(2); }
  const root = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).stdout.trim() || process.cwd();
  const plan = planChecks({ root, base: choice.base });
  const { run, structureProblems, receiptFor } = loadRun(resolveRunDir(root, argValue(args, '--run')));
  const candidate = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  const extras = { structureProblems, receiptProblems: receiptFor(candidate), uncommitted: uncommittedPaths(root), freshness: await freshnessFor(root, plan) };
  const verdict = validateRunEvidence(evidenceInputFor(run, candidate, plan, extras, await demandsFor(root, plan)));
  console.log(args.includes('--json') ? JSON.stringify({ plan, verdict }, null, 2) : formatEvidenceSummary(plan, verdict));
  process.exit(args.includes('--strict') && verdict.state !== 'COMPLETE' ? 1 : 0);
};

const isDirectRun = (): boolean => {
  try { return realpathSync(process.argv[1] ?? '') === fileURLToPath(import.meta.url); } catch { return false; }
};

if (isDirectRun()) await runCli();
