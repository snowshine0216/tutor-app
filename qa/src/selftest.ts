// Pure: T56 `npm run verify:selftest` verifies the verifier. Each qa/selftest/<name>.patch seeds one known bug; its
// header says which verify step must fail and what that step's output must name. selftest-cli.ts applies each patch
// in a throwaway worktree, runs the whole verify there, and these functions judge and report the runs.
import { stripVTControlCharacters } from 'node:util';
import { VERIFY_STEPS } from './steps';

export type Seed = { name: string; bug: string; step: string; expect: string[] };
type RunStep = { name: string; status: string; output: string };
export type SeedRun = { applied: boolean; applyError: string; report?: { ok: boolean; steps: readonly RunStep[] } };
export type Verdict = { caught: boolean; reason: string };
export type SeedResult = { seed: Seed; verdict: Verdict };

const STEP_NAMES: readonly string[] = VERIFY_STEPS.map((s) => s.name);

const headerValues = (header: readonly string[], key: string) =>
  header.flatMap((l) => { const m = l.match(new RegExp(`^#\\s*${key}:\\s*(.+?)\\s*$`)); return m ? [m[1]] : []; });

export const parseSeed = (name: string, text: string): Seed => {
  const where = `qa/selftest/${name}.patch`;
  const lines = text.split('\n');
  const diffAt = lines.findIndex((l) => l.startsWith('diff --git '));
  if (diffAt < 0) throw new Error(`${where} has no diff: add the patch below its header`);
  const header = lines.slice(0, diffAt);
  const [bug] = headerValues(header, 'bug');
  const [step] = headerValues(header, 'step');
  const expect = headerValues(header, 'expect');
  if (!bug || !step || !expect.length) throw new Error(`${where} needs "# bug:", "# step:" and at least one "# expect:" line above the diff`);
  if (!STEP_NAMES.includes(step)) throw new Error(`${where}: "${step}" is not a verify step (${STEP_NAMES.join(', ')})`);
  return { name, bug, step, expect };
};

export const judgeSeed = (seed: Seed, run: SeedRun): Verdict => {
  if (!run.applied) return { caught: false, reason: `the patch no longer applies to HEAD: refresh qa/selftest/${seed.name}.patch (${run.applyError.trim()})` };
  if (!run.report || !run.report.steps.length) return { caught: false, reason: 'verify wrote no report' };
  const failed = run.report.steps.filter((s) => s.status !== 'pass');
  if (run.report.ok && !failed.length) return { caught: false, reason: 'verify passed: the seeded bug escaped' };
  const at = failed.find((s) => s.status === 'fail' && s.name === seed.step);
  if (!at) return { caught: false, reason: `verify failed at ${failed.map((s) => s.name).join(', ') || 'no step'}, not at ${seed.step}` };
  const unnamed = seed.expect.find((e) => !stripVTControlCharacters(at.output).includes(e));
  if (unnamed) return { caught: false, reason: `${seed.step} failed but did not name "${unnamed}"` };
  return { caught: true, reason: `${seed.step} failed and named ${seed.expect.join(', ')}` };
};

/**
 * T57 X4-8: a seed's expected text might already be in HEAD's own failures, so the seeds count only against a HEAD
 * whose own verify passed on a clean tree. Returns why not, or null.
 */
export const headProblem = (report: { sha?: string; dirty?: boolean; ok?: boolean } | undefined, sha: string): string | null => {
  if (!report) return 'no verify report: run npm run verify on the committed HEAD first';
  if (!report.sha || (!sha.startsWith(report.sha) && !report.sha.startsWith(sha))) return `the latest verify ran at ${report.sha}, not HEAD ${sha}: run npm run verify first`;
  if (report.dirty !== false) return 'the latest verify ran on a dirty tree: commit, then run npm run verify';
  return report.ok ? null : 'the latest verify of HEAD did not pass: a seed is judged only against a passing HEAD';
};

export const selftestExit = (results: readonly SeedResult[]): number =>
  results.length > 0 && results.every((r) => r.verdict.caught) ? 0 : 1;

const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

export const renderSelftest = (results: readonly SeedResult[], sha: string): string => {
  const caught = results.filter((r) => r.verdict.caught).length;
  const rows = results.map(({ seed, verdict }) =>
    `| ${seed.name} | ${cell(seed.bug)} | ${seed.step} | ${verdict.caught ? 'caught' : 'ESCAPED'} | ${cell(verdict.reason)} |`);
  return [
    '| Seed | Bug | Must fail at | Result | Why |',
    '|---|---|---|---|---|',
    ...rows,
    '',
    `# selftest: ${selftestExit(results) === 0 ? 'PASS' : 'FAIL'} (${caught} of ${results.length} seeded bugs caught) at ${sha}`,
    '',
  ].join('\n');
};

export const parseSelftestArgs = (argv: readonly string[]): { only: string[] } => {
  if (!argv.length) return { only: [] };
  const [flag, value] = argv;
  if (flag !== '--only') throw new Error(`unknown argument ${flag} (usage: verify:selftest [--only seed,seed])`);
  if (!value || argv.length > 2) throw new Error('--only needs one comma-separated list of seed names');
  return { only: value.split(',').map((s) => s.trim()).filter(Boolean) };
};
