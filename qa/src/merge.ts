// Pure: may the agent merge this PR without the parent (QD10)? Low risk = proven, small, product-only, cleanly mergeable.
// Merging is reversible (git revert) and does not reach the child until the parent pulls and restarts the app.
import { selectedReportProblems, type VerificationProof } from './blast/report-proof';
import { hostedProblems, type HostedRun } from './hosted';
import { isPolicyInput } from './acceptance';
import { EVAL_PATHS, type RunReport } from './evidence';

export type PrFile = { path: string; additions: number; deletions: number };
export type PrInfo = {
  number: number; state: string; baseRefName: string; headRefOid: string; isDraft: boolean;
  hosted?: HostedRun; mergeable: string; mergeStateStatus: string; checks: readonly { name: string; state: string }[]; files: readonly PrFile[];
};
export type TaskResult = { task: string; ok: boolean; problems: readonly string[]; forParent: readonly string[]; signed: readonly string[] };
export type MergeInput = { pr: PrInfo; headSha: string; treeClean: boolean; report: RunReport | undefined; tasks: readonly TaskResult[]; verification?: VerificationProof };

export const MAX_LINES = 400;
const GH_FILE_LIMIT = 100;
const GREEN = new Set(['SUCCESS', 'NEUTRAL', 'SKIPPED']);
// The one-way doors of a merge: the gate itself, what the model is told, the calculator, the schema, dependencies.
const PARENT_REVIEWS = (p: string) =>
  isPolicyInput(p) || p.startsWith('qa/') || EVAL_PATHS.includes(p) ||
  p === 'shared/src/verify.ts' || p.startsWith('backend/src/store/') || /(^|\/)package(-lock)?\.json$/.test(p);

const prProblems = ({ pr }: MergeInput): string[] => [
  ...(pr.state === 'OPEN' ? [] : [`PR #${pr.number} is ${pr.state}, not open`]),
  ...(pr.baseRefName === 'main' ? [] : [`PR #${pr.number} targets ${pr.baseRefName}; merge:safe only merges into main`]),
  ...(pr.isDraft ? [`PR #${pr.number} is a draft`] : []),
  ...(pr.state === 'OPEN' && (pr.mergeable !== 'MERGEABLE' || pr.mergeStateStatus !== 'CLEAN')
    ? [`PR #${pr.number} is not cleanly mergeable (${pr.mergeable}, ${pr.mergeStateStatus}): update the branch`] : []),
  ...hostedProblems(pr.hosted, pr.headRefOid, pr.number),
  ...pr.checks.filter((c) => !GREEN.has(c.state)).map((c) => `check ${c.name} is ${c.state}`),
];

const proofProblems = (i: MergeInput): string[] => {
  if (i.headSha !== i.pr.headRefOid) return [`check out the PR head ${i.pr.headRefOid} first (local HEAD is ${i.headSha})`];
  if (!i.treeClean) return ['the working tree has uncommitted changes'];
  if (!i.report) return ['no verify report: run npm run verify'];
  if (i.report.sha !== i.headSha || i.report.dirty) return [`the verify report is from ${i.report.sha}, not the PR head: run npm run verify`];
  if (!i.report.ok) return ['npm run verify did not pass'];
  return i.verification ? selectedReportProblems(i.report, i.verification) : [];
};

const taskProblems = (i: MergeInput): string[] => (i.tasks.length === 0
  ? ['no commit names a task (QD15), so nothing was proven: the parent merges it']
  : i.tasks.flatMap((t) => [
  ...(t.ok ? [] : [`${t.task} is not proven: ${t.problems.join('; ')}`]),
  ...(t.forParent.length ? [`${t.task} has a human AC for the parent: ${t.forParent.join('; ')}`] : []),
  ...(t.signed.length ? [`${t.task} has a human AC (signed off: ${t.signed.join('; ')}); a sign-off is the parent's word, so the parent merges`] : []),
]));

const diffProblems = ({ pr, verification }: MergeInput): string[] => {
  if (pr.files.length >= GH_FILE_LIMIT) return [`the PR lists ${pr.files.length} files, so GitHub may have cut the list; the parent merges it`];
  const doors = verification ? [] : pr.files.map((f) => f.path).filter(PARENT_REVIEWS);
  const lines = pr.files.reduce((n, f) => n + f.additions + f.deletions, 0);
  return [
    ...(doors.length ? [`the PR touches files the parent reviews: ${doors.join(', ')}`] : []),
    ...(lines > MAX_LINES ? [`the PR changes ${lines} lines; merge:safe takes at most ${MAX_LINES}`] : []),
  ];
};

export const judgeMerge = (i: MergeInput): { ok: boolean; reasons: string[] } => {
  const level = i.verification?.input.blast.level;
  const review = level && level !== 'Small' ? [`${level} PR requires the parent`] : [];
  const reasons = [...prProblems(i), ...proofProblems(i), ...(level === 'Small' ? [] : taskProblems(i)), ...diffProblems(i), ...review];
  return { ok: reasons.length === 0, reasons };
};

// QD15 (P2 review #8): a commit names its tasks right after "type(scope): ", as in "feat(qa): T50 …" or
// "docs(qa): T43 T44 logs …". A passing mention elsewhere ("same bug as T18") names nothing.
// A colon or slash after an id, and no space after the colon, still name it (T57 C3-7).
const NAMED_TASKS = /^[a-z]+(?:\([^)]*\))?!?:\s*((?:T\d+[a-z]?(?:[\s,/:]+|$))+)/;

export const tasksIn = (messages: readonly string[]): string[] =>
  [...new Set(messages.flatMap((m) => (NAMED_TASKS.exec(m.split('\n')[0])?.[1] ?? '').match(/T\d+[a-z]?/g) ?? []))];

// `npm run merge:safe -- <pr> [--dry-run]`; anything else is a usage error, so a typo never turns a preview into a merge (T57 X12-5).
export const parseMergeArgs = (argv: readonly string[]): { pr: string; dryRun: boolean } => {
  const [pr, flag, ...rest] = argv;
  if (!/^\d+$/.test(pr ?? '') || rest.length || (flag !== undefined && flag !== '--dry-run')) {
    throw new Error('usage: npm run merge:safe -- <pr number> [--dry-run]');
  }
  return { pr, dryRun: flag === '--dry-run' };
};
