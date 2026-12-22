// Classify one shell command line for the Claude PreToolUse hook (docs/SPEC-qa.md Rule 4). Each segment is read
// on its own (review #10); quotes, refspecs and the working directory are read the way the shell reads them (review #3, #7).
import { isDataPath, literal, operands } from './bash-paths';
import { isAbsolute } from 'node:path';
import { extractHeredocs, HEREDOC_MARK, nestedCommands, parseSegment, splitCommand, type Segment } from './shell';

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
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash']);
// A shell, or `source` / `.`, runs what it is fed: a heredoc body or a pipe (T57).
const runsShell = (s: Segment) => SHELLS.has(s.program) || s.program === 'source' || s.program === '.';
// Programs whose heredoc body is code. Shells, `source` and `.` are read as shell before this set is asked.
const INTERPRETERS = new Set(['python', 'python3', 'node', 'tsx', 'deno', 'bun', 'perl', 'ruby', 'sqlite3', 'psql']);
const ALWAYS_DESTROYS = new Set(['rm', 'rmdir', 'mv', 'tee', 'dd', 'truncate', 'shred', 'unlink']);
const TARGET_LAST = new Set(['cp', 'rsync', 'install', 'ln']);
const CODE_WRITES = /\b(shutil\.rmtree|rmtree|os\.remove|os\.unlink|write_text|write_bytes)\b|\b(rm|rmdir|unlink|writeFile|appendFile|rename|copyFile|cp|truncate)(Sync)?\(|\bopen\([^)]*,\s*['"][wa+]/;
const SQL_WRITES = /\b(DELETE\s+FROM|UPDATE\s+\w+\s+SET|DROP\s+TABLE|INSERT\s+INTO|REPLACE\s+INTO)\b/i;
const PAID_ROUTE = /\/api\/(grade|regrade|explain|practice|speak|lab\/run|settings\/ping|trace\/\d+\/replay)\b/;

// Text a message program carries (commit messages, echo) is not run, so its quoted parts are blanked. A quoted
// redirect target is not text: `echo x > "<data>/a"` writes there, so it is kept (T55b).
const blank = (raw: string) => raw.replace(/(>\|?\s*)?('[^']*'|"(?:[^"\\$`]|\\.)*")/g, (m, redirect?: string) => (redirect ? m : '""'));
const gitParts = (args: readonly string[]) => {
  const cfg: string[] = [];
  let i = 0;
  while (i < args.length && args[i].startsWith('-')) {
    if (args[i] === '-c') { cfg.push(args[i + 1] ?? ''); i += 2; continue; }
    i += ['-C', '--git-dir', '--work-tree', '--namespace'].includes(args[i]) ? 2 : 1;
  }
  return { cfg, sub: args[i] ?? '', rest: args.slice(i + 1) };
};
const isMessageProgram = (s: Segment) =>
  ['echo', 'printf', 'gh'].includes(s.program) || (s.program === 'git' && ['commit', 'tag', 'notes', 'log', 'show'].includes(gitParts(s.args).sub));
const viewOf = (s: Segment) => (isMessageProgram(s) ? blank(s.raw) : s.raw);

// --- G1: the live data -------------------------------------------------------------------------------------------
const inDataDir = (cwd?: string) => isDataPath('.', cwd);
// Preserve quoted filenames. Only code and assignments contain embedded path operands.
const touchesData = (s: Segment, cwd?: string) => {
  if (inDataDir(cwd) || s.tokens.some(t => isDataPath(t, cwd))) return true;
  if (CODE_WRITES.test(s.raw) || SQL_WRITES.test(s.raw))
    return s.raw.split(/[\s'"=(),<>]/).some(part => isDataPath(literal(part), cwd));
  return s.tokens.some(t => t.includes('=') && isDataPath(t.slice(t.indexOf('=') + 1), cwd));
};
const targetOf = (s: Segment) => {
  const attached = s.args.find(a => /^(--target-directory=|-t.)/.test(a));
  if (attached) return attached.replace(/^(--target-directory=|-t)/, '');
  const t = s.args.findIndex((a) => a === '-t' || a === '--target-directory');
  return t >= 0 ? s.args[t + 1] ?? '' : [...s.args].reverse().find((a) => !a.startsWith('-')) ?? '';
};
const cleansIgnored = (s: Segment) => {
  const g = s.program === 'git' ? gitParts(s.args) : undefined;
  return !!g && g.sub === 'clean' && g.rest.some((a) => /^-[a-zA-Z]*[xX]/.test(a));
};
// git log/show/diff --output=<file> writes the file like a redirect does (T57 C4-1).
const outputTargets = (s: Segment) => (s.program !== 'git' ? [] : s.args.flatMap((a, i) =>
  a.startsWith('--output=') ? [a.slice('--output='.length)] : a === '--output' ? [s.args[i + 1] ?? ''] : []));
const destroysData = (s: Segment, cwd: string | undefined): boolean => {
  const paths = operands(s.raw);
  const writes = [...paths.redirects, ...outputTargets(paths)];
  if (writes.some((t) => isDataPath(t, cwd) || (inDataDir(cwd) && !isAbsolute(t)))) return true;
  if (TARGET_LAST.has(s.program)) return isDataPath(targetOf(paths), cwd) || inDataDir(cwd);
  if (!touchesData(paths, cwd)) return false;
  if (ALWAYS_DESTROYS.has(s.program)) return true;
  if (s.program === 'find') return /\s-delete\b|\s-exec(dir)?\s+(rm|mv|shred|unlink|truncate)\b/.test(s.raw);
  if (s.program === 'sqlite3' && !s.args.includes('-readonly')) return true;
  return !isMessageProgram(s) && (SQL_WRITES.test(s.raw) || CODE_WRITES.test(s.raw));
};
// `find backend/data … | xargs rm` and `ls … | sh`: the data path and the destroying command sit in different segments.
const pipedIntoDestroyer = (segs: readonly Segment[], cwd: string | undefined) => {
  const first = segs.findIndex((s) => touchesData(operands(s.raw), cwd));
  return first >= 0 && segs.slice(first + 1).some((s) => (s.viaXargs && (ALWAYS_DESTROYS.has(s.program) || TARGET_LAST.has(s.program))) || runsShell(s));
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
  if (destroysData(s, cwd) || cleansIgnored(s)) return hit('G1', 'deny');
  if (/QA_APPROVED_GATE_CHANGE\s*=/.test(viewOf(s))) return hit('G2', 'deny');
  if (git?.sub === 'push' && pushesProtected(git.rest)) return hit('G3', 'deny');
  if (bypassesHooks(s)) return hit('G4', 'deny');
  if (spends(s)) return hit('G5', 'ask');
  if (merges(s) || (git?.sub === 'push' && forcePush(git.rest))) return hit('G6', 'ask');
  return { decision: 'allow' };
};

const nextCwd = (s: Segment, cwd: string | undefined) => {
  if (s.program !== 'cd' && s.program !== 'pushd') return cwd;
  const to = operands(s.raw).args.find((a) => !a.startsWith('-'));
  if (!to) return undefined;
  return isAbsolute(to) || to.startsWith('~') || !cwd ? to : `${cwd}/${to}`;
};

// A body fed to python, node, sqlite3 … is code, not shell: it destroys data only if it names the path and writes.
const codeDecision = (body: string): Decision =>
  /backend\/data/i.test(body) && (CODE_WRITES.test(body) || SQL_WRITES.test(body) || /\brm\s+-\w*r/.test(body)) ? hit('G1', 'deny') : { decision: 'allow' };

const RANK: Record<Verdict, number> = { allow: 0, ask: 1, deny: 2 };
const worst = (ds: readonly Decision[]): Decision => ds.reduce((a, b) => (RANK[b.decision] > RANK[a.decision] ? b : a), { decision: 'allow' });

const collect = (cmd: string, cwd: string | undefined, depth: number): Decision[] => {
  if (depth > 4) return [];
  const { text, bodies } = extractHeredocs(cmd);
  const out: Decision[] = [];
  let here = cwd;
  for (const pipeline of splitCommand(text)) {
    const segs = pipeline.map(parseSegment);
    const start = here;
    const bodyKind = segs.some(runsShell) ? 'shell'
      : segs.some((s) => INTERPRETERS.has(s.program)) ? 'code' : 'text';
    for (const s of segs) {
      out.push(segmentDecision(s, here), ...nestedCommands(s).flatMap((n) => collect(n, here, depth + 1)));
      const marks = [...s.raw.matchAll(HEREDOC_MARK)].map((m) => bodies[Number(m[1])]);
      if (bodyKind === 'shell') out.push(...marks.flatMap((b) => collect(b, here, depth + 1)));
      if (bodyKind === 'code') out.push(...marks.map(codeDecision));
      here = nextCwd(s, here);
    }
    if (pipedIntoDestroyer(segs, start)) out.push(hit('G1', 'deny'));
  }
  return out;
};

export const classifyCommand = (cmd: string, cwd?: string): Decision => worst(collect(cmd, cwd && literal(cwd), 0));
