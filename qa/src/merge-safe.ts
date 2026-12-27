// I/O edge of `npm run merge:safe -- <pr> [--dry-run]`: gather the PR, the local proof and each task's verdict, judge
// (qa/src/merge.ts), and squash-merge only a low-risk PR. A bare `gh pr merge` still needs the parent (G6).
import { spawnSync } from 'node:child_process';
import { judgeMerge, parseMergeArgs, tasksIn, type PrInfo, type TaskResult } from './merge';
import { latestReport, latestRunDir, taskVerdict } from './task-verdict';
import { verificationProof } from './blast/proof-files';
import { changedPathsFromGit } from './parent-review';
import { treeStatus } from './tree-status';

const args = (() => { try { return parseMergeArgs(process.argv.slice(2)); } catch (e) { console.error((e as Error).message); return process.exit(2); } })();
const { pr: prArg, dryRun } = args;

// GH_TOKEN would override the account chosen with `gh auth switch` (see ~/.claude/CLAUDE.md).
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !['GH_TOKEN', 'GITHUB_TOKEN'].includes(k)));
const gh = (...args: string[]) => spawnSync('gh', args, { encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
const git = (...args: string[]) => spawnSync('git', args, { encoding: 'utf8' }).stdout.trim();

type RawCheck = { name?: string; context?: string; conclusion?: string; state?: string; status?: string };
type RawPr = Omit<PrInfo, 'checks'> & { baseRefOid: string } & { statusCheckRollup: RawCheck[]; commits: { messageHeadline: string; messageBody: string }[] };

const view = gh('pr', 'view', prArg, '--json', 'number,state,baseRefName,baseRefOid,headRefOid,isDraft,mergeable,mergeStateStatus,statusCheckRollup,files,commits');
if (view.status !== 0) { console.error(view.stderr.trim()); process.exit(1); }
const raw = JSON.parse(view.stdout) as RawPr;
const api = (route: string) => {
  const response = gh('api', 'repos/{owner}/{repo}/actions/' + route);
  if (response.status !== 0) throw new Error('Cannot verify Tutor workflow: ' + response.stderr.trim());
  return JSON.parse(response.stdout);
};
const runs = api('workflows/verify.yml/runs?event=pull_request&head_sha=' + raw.headRefOid);
const run = runs.workflow_runs.find((r: { pull_requests: { number: number }[] }) =>
  r.pull_requests.some(p => p.number === raw.number));
const pr: PrInfo = {
  hosted: run && { ...run, jobs: api('runs/' + run.id + '/attempts/' + run.run_attempt + '/jobs').jobs },
  ...raw,
  checks: raw.statusCheckRollup.map((c) => ({ name: c.name ?? c.context ?? '?', state: c.conclusion || c.state || c.status || 'PENDING' })),
};

const root = git('rev-parse', '--show-toplevel');
const headSha = git('rev-parse', 'HEAD');
if (!/^[a-f0-9]{40}$/.test(raw.baseRefOid)) throw new Error('Cannot establish the GitHub comparison base');
const verification = verificationProof(root, latestRunDir(root), { base: raw.baseRefOid, candidate: pr.headRefOid });
const named = verification.input.blast.level === 'Small' ? [] : raw.commits;
const tasks: TaskResult[] = tasksIn(named.flatMap((c) => [c.messageHeadline, c.messageBody])).map((task) => {
  const t = taskVerdict(root, task);
  return t ? { task, ...t.verdict } : { task, ok: false, problems: [`no evidence file qa/evidence/${task}.yaml`], forParent: [], signed: [] };
});

const changedPaths = changedPathsFromGit(root, raw.baseRefOid, pr.headRefOid);
const verdict = judgeMerge({ pr, headSha, verification, changedPaths, treeClean: treeStatus().trim() === '', report: latestReport(root), tasks });
console.log(`# merge:safe PR #${pr.number}: ${verdict.ok ? 'LOW RISK' : 'NEEDS THE PARENT'}`);
console.log(`tasks: ${tasks.map((t) => t.task).join(', ') || 'none named'}; files: ${pr.files.length}`);
verdict.reasons.forEach((r) => console.log(`- ${r}`));
if (!verdict.ok) process.exit(1);
if (dryRun) { console.log('dry run: not merging'); process.exit(0); }

const merged = gh('pr', 'merge', prArg, '--squash', '--match-head-commit', pr.headRefOid);
process.stdout.write(merged.stdout + merged.stderr);
process.exit(merged.status ?? 1);
