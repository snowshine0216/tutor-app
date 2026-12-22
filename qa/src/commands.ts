// Classify one shell command line for the Claude PreToolUse hook (docs/SPEC-qa.md Rule 4). Each segment is read
// on its own (review #10); quotes, refspecs and the working directory are read the way the shell reads them (review #3, #7).
import { homedir } from 'node:os';
import { CODE_WRITES, SQL_WRITES, codeDestroysParent, destroysData, destroysParent, gitParts, INTERPRETERS, isMessageProgram, pipedDestroys, runsShell, writes } from './bash-data';
import { literal } from './bash-paths';
import { duringOneCall } from './bash-memo';
import { walkCommand, type Judge } from './bash-walk';
import type { Segment } from './shell';

export type Verdict = 'allow' | 'ask' | 'deny';
export type Decision = { decision: Verdict; rule?: string; reason?: string };

export const REASONS = {
  G1: "backend/data is the child's live history and photos. Use a temp dataDir (testConfig(), qa/e2e/server.ts); the parent does data changes by hand, after a backup.",
  G2: 'Only the parent approves a gate, baseline or check change. Ask the parent to commit it from their own terminal.',
  G3: 'Never push to a protected branch. Push the feature branch and open a PR; the parent merges.',
  G4: 'Do not bypass the pre-commit guard. Fix what it reports, or ask the parent.',
  G5: 'This spends money on model or voice calls. State the expected cost and get the parent’s OK first.',
  G6: 'Merging, publishing or force-pushing needs the parent’s explicit go-ahead. A low-risk PR goes through npm run merge:safe -- <pr> instead (QD10).',
} as const;
type Rule = keyof typeof REASONS;
const hit = (rule: Rule, decision: Exclude<Verdict, 'allow'>): Decision => ({ decision, rule, reason: REASONS[rule] });

const PROTECTED = new Set(['main', 'trunk']);
const PAID_ROUTE = /\/api\/(grade|regrade|explain|practice|speak|lab\/run|settings\/ping|trace\/\d+\/replay)\b/;

// Text a message program carries (commit messages, echo) is not run, so its quoted parts are blanked. A quoted
// redirect target is not text: `echo x > "<data>/a"` writes there, so it is kept (T55b).
const blank = (raw: string) => raw.replace(/(>\|?\s*)?('[^']*'|"(?:[^"\\$`]|\\.)*")/g, (m, redirect?: string) => (redirect ? m : '""'));
const viewOf = (s: Segment) => (isMessageProgram(s) ? blank(s.raw) : s.raw);

// --- G1: the live data (bash-data.ts) --------------------------------------------------------------------------
const cleansIgnored = (s: Segment) => {
  const g = s.program === 'git' ? gitParts(s.args) : undefined;
  return !!g && g.sub === 'clean' && g.rest.some((a) => /^-[a-zA-Z]*[xX]/.test(a));
};

// --- G3, G4, G6: git -------------------------------------------------------------------------------------------
const VALUE_FLAGS = new Set(['-m', '-F', '-C', '-c', '-t', '--message', '--file', '--author', '--date', '--template', '--trailer', '--cleanup', '--fixup', '--squash', '-o', '--push-option', '--reuse-message', '--reedit-message']);
const flagsOf = (rest: readonly string[]) => rest.filter((a, i) => {
  const prev = rest[i - 1] ?? '';
  return !(VALUE_FLAGS.has(prev) || /^-[a-zA-Z]*[mFCct]$/.test(prev));
});
const positionals = (rest: readonly string[]) => flagsOf(rest).filter((a) => !a.startsWith('-'));
const refTarget = (spec: string) => spec.replace(/^\+/, '').split(':').pop()!.replace(/^refs\/heads\//, '');

const pushesProtected = (rest: readonly string[]) =>
  rest.includes('--all') || rest.includes('--mirror') || positionals(rest).slice(1).some((spec) => PROTECTED.has(refTarget(spec)));
const forcePush = (rest: readonly string[]) =>
  flagsOf(rest).some((a) => /^--force(-with-lease|-if-includes)?(=|$)/.test(a) || /^-[a-zA-Z]*f[a-zA-Z]*$/.test(a)) ||
  positionals(rest).slice(1).some((spec) => spec.startsWith('+'));

const HOOKS_KEY = /^core\.hookspath$/i;
const badHooksValue = (v: string | undefined) => v !== undefined && v !== '.githooks';
const configBypasses = (rest: readonly string[]) => {
  const k = rest.findIndex((a) => HOOKS_KEY.test(a));
  if (k < 0) return false;
  if (rest.some((a) => ['--unset', '--unset-all', 'unset'].includes(a))) return true;
  if (rest.some((a) => ['--get', '--get-all', 'get', '--show-origin'].includes(a))) return false;
  return badHooksValue(rest[k + 1]);
};
const bypassesHooks = (s: Segment) => {
  const envBypass = [...s.envs, ...(s.program === 'export' ? s.args : [])].some((e) => /hookspath/i.test(e));
  if (envBypass) return true;
  if (s.program !== 'git') return false;
  const g = gitParts(s.args);
  const cfgBypass = g.cfg.some((c) => /^core\.hookspath(=|$)/i.test(c) && badHooksValue(c.split('=')[1] ?? ''));
  const flags = flagsOf(g.rest);
  const noVerify = flags.includes('--no-verify') || (g.sub === 'commit' && flags.some((a) => /^-[a-zA-Z]*n[a-zA-Z]*$/.test(a)));
  return cfgBypass || noVerify || (g.sub === 'config' && configBypasses(g.rest));
};

// --- per segment ------------------------------------------------------------------------------------------------
// G5 and G6 read the program and its arguments, so a quoted word that only mentions a command does not count.
const PACKAGE_RUNNERS = new Set(['npm', 'npx', 'pnpm', 'yarn']);
const HTTP_CLIENTS = new Set(['curl', 'wget', 'http', 'xh']);
const spends = (s: Segment) => {
  const assigns = [...s.envs, ...(s.program === 'export' ? s.args : [])];
  const args = s.args;
  return assigns.some((a) => /^(ALLOW_SPEND|LIVE)=1$/.test(a)) ||
    (PACKAGE_RUNNERS.has(s.program) && args.some((a) => a === 'test:live' || a === 'voice:spike')) ||
    (!isMessageProgram(s) &&
      (args.includes('--live') || args.includes('--mode=live') || args.some((a, i) => a === '--mode' && args[i + 1] === 'live'))) ||
    (HTTP_CLIENTS.has(s.program) && args.some((a) => PAID_ROUTE.test(a)));
};
// The REST merge endpoint is the same door as `gh pr merge`. Only `npm run merge:safe` merges without the parent (QD10).
const apiMerge = (s: Segment) => {
  const m = s.args.findIndex((a) => a === '-X' || a === '--method');
  const method = (m >= 0 ? s.args[m + 1] : s.args.find((a) => /^(-X|--method=)/.test(a))?.replace(/^(-X|--method=)/, '')) ?? '';
  return s.program === 'gh' && s.args[0] === 'api' && method.toUpperCase() === 'PUT' && s.args.some((a) => /\/pulls\/\d+\/merge\b/.test(a));
};
const merges = (s: Segment) =>
  (s.program === 'gh' && s.args[0] === 'pr' && s.args[1] === 'merge') || apiMerge(s) || (PACKAGE_RUNNERS.has(s.program) && s.args[0] === 'publish');

const segmentDecision = (s: Segment, cwd: string | undefined): Decision => {
  const git = s.program === 'git' ? gitParts(s.args) : undefined;
  if (destroysData(s, cwd) || destroysParent(s, cwd) || cleansIgnored(s)) return hit('G1', 'deny');
  if (/QA_APPROVED_GATE_CHANGE\s*=/.test(viewOf(s))) return hit('G2', 'deny');
  if (git?.sub === 'push' && pushesProtected(git.rest)) return hit('G3', 'deny');
  if (bypassesHooks(s)) return hit('G4', 'deny');
  if (spends(s)) return hit('G5', 'ask');
  if (merges(s) || (git?.sub === 'push' && forcePush(git.rest))) return hit('G6', 'ask');
  return { decision: 'allow' };
};

// A body fed to python, node, sqlite3 … is code, not shell: it destroys data only if it names the path and writes.
const codeDecision = (body: string, cwd: string | undefined): Decision => {
  const named = /backend\/data/i.test(body) && (CODE_WRITES.test(body) || SQL_WRITES.test(body) || /\brm\s+-\w*r/.test(body));
  return named || codeDestroysParent(body, cwd) ? hit('G1', 'deny') : { decision: 'allow' };
};

const RANK: Record<Verdict, number> = { allow: 0, ask: 1, deny: 2 };
const worst = (ds: readonly Decision[]): Decision => ds.reduce((a, b) => (RANK[b.decision] > RANK[a.decision] ? b : a), { decision: 'allow' });

// Work that runs past the budget (bash-memo.ts) is refused like any other value that is too large to follow.
const TOO_LARGE: Decision = { decision: 'deny', rule: 'G1', reason: 'This command is too large to check before the hook gives up. Split it into smaller commands.' };

const judge: Judge<Decision> = {
  segment: (s, cwd) => [segmentDecision(s, cwd)],
  code: (body, cwd) => [codeDecision(body, cwd)],
  pipeline: (views, cwd) => (pipedDestroys(views, cwd) ? [hit('G1', 'deny')] : []),
  overflow: (s) => (writes(s) ? [hit('G1', 'deny')] : []),
  runsShell,
  runsCode: (s) => INTERPRETERS.has(s.program),
};

export const classifyCommand = (cmd: string, cwd?: string): Decision =>
  duringOneCall(() => worst(walkCommand(cmd, cwd && literal(cwd), judge, process.env.HOME || homedir())), TOO_LARGE);
