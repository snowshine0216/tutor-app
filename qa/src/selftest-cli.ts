// I/O edge of `npm run verify:selftest` (T56): for each qa/selftest/<name>.patch, make a throwaway worktree at HEAD,
// clone the installed node_modules into it, apply the seed, run the whole `npm run verify` there and judge its report.
// The seeded run never sees .env (it is not in git) and never gets ALLOW_SPEND, so a seed cannot reach a paid API.
// The seeds are read from HEAD, the commit the report names (T57 X4-7), and count only when HEAD's own verify passed
// (X4-8), so an expected text cannot be a failure HEAD already had.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runDirName } from './report';
import { latestReport } from './task-verdict';
import { headProblem, judgeSeed, parseSeed, parseSelftestArgs, renderSelftest, selftestExit, type Seed, type SeedResult, type SeedRun } from './selftest';
import { treeStatus } from './tree-status';

const sh = (cmd: string, args: readonly string[], cwd: string, env: NodeJS.ProcessEnv = process.env) =>
  spawnSync(cmd, args, { cwd, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const git = (root: string, args: readonly string[]) => sh('git', args, root).stdout.trim();

const root = git(process.cwd(), ['rev-parse', '--show-toplevel']);
const sha = git(root, ['rev-parse', 'HEAD']);
const workspaces = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { workspaces: string[] }).workspaces;
const SEED_DIR = 'qa/selftest';
const { only } = parseSelftestArgs(process.argv.slice(2));
// Untrimmed: a patch's last line may be a blank context line.
const atHead = (path: string) => sh('git', ['show', `${sha}:${path}`], root).stdout;
const all = git(root, ['ls-tree', '--name-only', sha, `${SEED_DIR}/`]).split('\n').filter((f) => f.endsWith('.patch')).sort()
  .map((f) => ({ ...parseSeed(f.slice(SEED_DIR.length + 1).replace(/\.patch$/, ''), atHead(f)), text: atHead(f) }));
const unknown = only.filter((n) => !all.some((s) => s.name === n));
if (unknown.length) throw new Error(`no seed named ${unknown.join(', ')} in qa/selftest/`);
const seeds = only.length ? all.filter((s) => only.includes(s.name)) : all;

// APFS clones (cp -c) are near free; relative workspace links inside node_modules then point into the worktree.
const cloneModules = (dir: string) => ['.', ...workspaces].map((w) => join(w, 'node_modules'))
  .filter((m) => existsSync(join(root, m)))
  .forEach((m) => {
    const c = sh('cp', ['-cR', join(root, m), join(dir, m)], root);
    if (c.status !== 0 && sh('cp', ['-R', join(root, m), join(dir, m)], root).status !== 0) throw new Error(`could not copy ${m}: ${c.stderr}`);
  });

const { ALLOW_SPEND: _spend, QA_REUSE: _reuse, TUTOR_DATA_DIR: _data, ...env } = process.env;

type HeadSeed = Seed & { text: string };

const runSeed = (seed: HeadSeed, dir: string, keep: string): SeedRun => {
  const applied = spawnSync('git', ['apply', '--whitespace=nowarn', '-'], { cwd: dir, input: seed.text, encoding: 'utf8' });
  if (applied.status !== 0) return { applied: false, applyError: applied.stderr };
  cloneModules(dir);
  process.stdout.write(`selftest: ${seed.name} … `);
  sh('npm', ['run', '-s', 'verify'], dir, { ...env, QA_SEED_STEP: seed.step });
  const latest = join(dir, 'qa', 'runs', 'latest');
  const runDir = existsSync(latest) ? readFileSync(latest, 'utf8').trim() : '';
  const reportFile = join(runDir, 'report.json');
  if (!runDir || !existsSync(reportFile)) return { applied: true, applyError: '' };
  copyFileSync(join(runDir, 'report.md'), join(keep, `${seed.name}.md`));
  return { applied: true, applyError: '', report: JSON.parse(readFileSync(reportFile, 'utf8')) };
};

const inWorktree = (seed: HeadSeed, keep: string): SeedResult => {
  const dir = mkdtempSync(join(tmpdir(), `tutor-selftest-${seed.name}-`));
  const added = sh('git', ['worktree', 'add', '--detach', dir, sha], root);
  if (added.status !== 0) throw new Error(`git worktree add failed: ${added.stderr}`);
  try {
    const verdict = judgeSeed(seed, runSeed(seed, dir, keep));
    process.stdout.write(`${verdict.caught ? 'caught' : 'ESCAPED'}\n`);
    return { seed, verdict };
  } finally {
    sh('git', ['worktree', 'remove', '--force', dir], root);
    rmSync(dir, { recursive: true, force: true });
  }
};

const notReady = headProblem(latestReport(root), sha);
if (notReady) { process.stderr.write(`selftest: ${notReady}\n`); process.exit(1); }
if (treeStatus(root).trim()) process.stdout.write('selftest: the working tree has changes; the seeds run against HEAD only\n');
const keep = join(root, 'qa', 'runs', 'selftest', runDirName(new Date().toISOString(), sha));
mkdirSync(keep, { recursive: true });
const results = seeds.map((s) => inWorktree(s, keep));
const md = renderSelftest(results, sha.slice(0, 7));
writeFileSync(join(keep, 'selftest.md'), md);
process.stdout.write(`\n${md}\nreports: ${keep}\n`);
process.exit(selftestExit(results));
