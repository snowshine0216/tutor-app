// I/O edge of `npm run review:codex -- [base] …`: collect the range's diff, ACs, evidence and verify report, refuse
// anything private (review-codex.ts), and run `codex exec` with the brief in an empty temp folder, so the reply comes
// from the prompt alone. Writes qa/reviews/<branch>-codex.md (or --out). --prompt-only prints the prompt instead, for
// the fresh-context Claude reviewer.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { tasksIn } from './merge';
import { buildPrompt, isSentToReviewer, parseReviewArgs, refusals, reviewDocument, reviewFileName, section, taskBlock } from './review-codex';
import { latestReport } from './task-verdict';

const args = parseReviewArgs(process.argv.slice(2));
if (!args.ok) { console.error(args.error); process.exit(2); }

const run = (cmd: string, argv: string[], opts: { cwd?: string; input?: string } = {}) =>
  spawnSync(cmd, argv, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...opts });
const gitRaw = (...a: string[]) => run('git', a, { cwd: root });
const git = (...a: string[]) => gitRaw(...a).stdout.trim();
const root = run('git', ['rev-parse', '--show-toplevel']).stdout.trim();
const die = (msg: string, code = 1): never => { console.error(msg); process.exit(code); };

const sha = (ref: string) => { const r = gitRaw('rev-parse', '--verify', '--quiet', `${ref}^{commit}`); return r.status === 0 ? r.stdout.trim() : die(`not a commit: ${ref}`, 2); };
const baseSha = sha(args.base);
const headSha = sha(args.head);
const range = `${baseSha}...${headSha}`;
const DIFF = ['diff', '--no-color', '--no-ext-diff', '--no-textconv', range];

const paths = git('diff', '--name-only', range).split('\n').filter(Boolean);
if (paths.length === 0) die(`nothing to review: ${args.base}...${args.head} changes no file`);
const refused = refusals(paths, gitRaw(...DIFF).stdout);
if (refused.length) die(`review:codex REFUSED, nothing was sent:\n${refused.map((r) => `- ${r}`).join('\n')}`);

const sent = paths.filter(isSentToReviewer);
const withheld = paths.filter((p) => !isSentToReviewer(p));
const diff = sent.length ? gitRaw(...DIFF, '--', ...sent).stdout : '';

const atHead = (p: string) => { const r = gitRaw('show', `${headSha}:${p}`); return r.status === 0 ? r.stdout : undefined; };
const messages = git('log', '--format=%B%x1e', `${baseSha}..${headSha}`).split('\x1e').map((m) => m.trim()).filter(Boolean);
const tasks = tasksIn(messages);
const todos = readdirSync(join(root, 'tasks')).filter((f) => f.endsWith('.md')).map((f) => atHead(`tasks/${f}`) ?? '');
const acs = tasks.flatMap((t) => todos.map((todo) => taskBlock(todo, t)).find(Boolean) ?? []);
const evidence = tasks.flatMap((t) => { const text = atHead(`qa/evidence/${t}.yaml`); return text ? [{ task: t, text }] : []; });
const rules = section(atHead('CLAUDE.md') ?? '', 'Non-negotiables')?.replace(/^## /, '### ') ?? 'CLAUDE.md has no Non-negotiables section at this commit.';

const r = latestReport(root);
const report = !r ? 'No verify report.'
  : `npm run verify ${r.ok ? 'PASS' : 'FAIL'} at ${r.sha}${r.dirty ? ' (dirty tree)' : ''}${r.sha === headSha ? '' : ` (not the reviewed head ${headSha})`}`;

const brief = readFileSync(join(root, 'qa', 'prompts', 'review.md'), 'utf8');
const rangeText = `${args.base}...${args.head} = ${baseSha.slice(0, 7)}...${headSha.slice(0, 7)}, ${messages.length} commits, ${paths.length} files`;
const prompt = buildPrompt({ brief, range: rangeText, rules, acs, evidence, report, diff, withheld });
const promptKb = Math.ceil(Buffer.byteLength(prompt) / 1024);
if (promptKb > args.maxKb) die(`the prompt is ${promptKb} KB, over --max-kb ${args.maxKb}: review a narrower range (a task's commits) or raise --max-kb`);
if (args.promptOnly) { process.stdout.write(prompt); process.exit(0); }

// `codex` on PATH can be a broken npm shim; CODEX_BIN, then PATH, then the standalone install.
const codex = [process.env.CODEX_BIN, 'codex', join(homedir(), '.local', 'bin', 'codex')]
  .filter((c): c is string => Boolean(c)).find((c) => run(c, ['--version']).status === 0)
  ?? die('codex not found or not working: install it or set CODEX_BIN');
const tool = run(codex, ['--version']).stdout.trim();

const work = mkdtempSync(join(tmpdir(), 'review-codex-'));
const last = join(work, 'reply.md');
console.error(`review:codex: ${rangeText}, prompt ${promptKb} KB, ${withheld.length} withheld; running ${tool} in an empty folder…`);
const res = spawnSync(codex, ['exec', '--skip-git-repo-check', '--ephemeral', '-s', 'read-only', '-C', work, '-o', last, '-'],
  { input: prompt, encoding: 'utf8', stdio: ['pipe', 'ignore', 'inherit'], timeout: 45 * 60 * 1000 });
const reply = res.status === 0 ? (() => { try { return readFileSync(last, 'utf8'); } catch { return ''; } })() : '';
rmSync(work, { recursive: true, force: true });
if (res.status !== 0) die(`codex exec failed (exit ${res.status ?? res.signal}); nothing saved`);

const out = args.out ?? reviewFileName(git('rev-parse', '--abbrev-ref', 'HEAD'));
const doc = reviewDocument({
  range: rangeText, branch: git('rev-parse', '--abbrev-ref', 'HEAD'), tool, at: new Date().toISOString(),
  briefSha: createHash('sha256').update(brief).digest('hex').slice(0, 12), tasks, promptKb, withheld: withheld.length, reply,
});
mkdirSync(dirname(join(root, out)), { recursive: true });
writeFileSync(join(root, out), doc);
console.log(`review:codex: saved ${out}`);
