// I/O edge of `npm run review:codex -- [base] …`: collect the range's diff, ACs, evidence and verify report, refuse
// anything private (review-codex.ts), and run `codex exec` with the brief in an empty temp folder, so the reply comes
// from the prompt alone. Writes qa/reviews/<branch>-codex.md (or --out). --prompt-only prints the prompt instead, for
// the fresh-context Claude reviewer.
// T54 Codex review: renames are split (#1), paths are read raw (-z, #5) and literal (#8), every git output is complete
// (#7), the task entries come from the reviewed head (#9), the final prompt is screened (#3), --out is no symlink (#10).
// Round 2: prefixes are forced (#4), synthetic media must be in their MANIFEST at head (#3), the save is a rename (#8, #9).
// Round 3: a file renamed from a withheld path stays withheld (#5), a missing task entry is named (#6), the folder is checked again before the save (#7).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { isSyntheticPath, manifestEntries } from './guard';
import { tasksIn } from './merge';
import {
  buildPrompt, checked, parseReviewArgs, promptRefusals, refusals, renamesFrom, reviewDocument, reviewFileName, section, splitSent, taskBlock,
} from './review-codex';
import { latestReport } from './task-verdict';

const die = (msg: string, code = 1): never => { console.error(msg); process.exit(code); };
const args = parseReviewArgs(process.argv.slice(2));
if (!args.ok) die(args.error, 2);
const opts = args.ok ? args : die('unreachable');

const run = (cmd: string, argv: string[], cwd?: string) => spawnSync(cmd, argv, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const root = run('git', ['rev-parse', '--show-toplevel']).stdout.trim() || die('not inside a git repository');
const GIT = ['-c', 'core.quotePath=false', '--literal-pathspecs'];
const gitRaw = (...a: string[]) => run('git', [...GIT, ...a], root);
const git = (...a: string[]) => { try { return checked(gitRaw(...a), `git ${a[0]}`); } catch (e) { return die((e as Error).message); } };
const zList = (text: string) => text.split('\0').filter(Boolean);

const sha = (ref: string) => { const r = gitRaw('rev-parse', '--verify', '--quiet', `${ref}^{commit}`); return r.status === 0 ? r.stdout.trim() : die(`not a commit: ${ref}`, 2); };
const baseSha = sha(opts.base);
const headSha = sha(opts.head);
const range = `${baseSha}...${headSha}`;
const DIFF = ['diff', '--no-renames', '--no-color', '--no-ext-diff', '--no-textconv', '--src-prefix=a/', '--dst-prefix=b/', range];

// --out is checked before anything is sent: inside qa/reviews/ on disk too, and never a symlink (#10).
const out = opts.out ?? reviewFileName(git('rev-parse', '--abbrev-ref', 'HEAD').trim());
const outPath = join(root, out);
mkdirSync(dirname(outPath), { recursive: true });
const isLink = (p: string) => { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } };
const reviews = join(realpathSync(root), 'qa', 'reviews');
const checkOut = () => {
  if (isLink(outPath)) die(`${out} is a symlink; review:codex writes only a plain file inside qa/reviews/`, 2);
  const outDir = realpathSync(dirname(outPath));
  if (outDir !== reviews && !outDir.startsWith(reviews + sep)) die(`${out} resolves outside qa/reviews/ (a symlinked folder)`, 2);
};
checkOut();

const atRef = (ref: string, p: string) => { const r = gitRaw('show', `${ref}:${p}`); return r.status === 0 ? r.stdout : undefined; };
const blobSha = (p: string) => {
  const r = spawnSync('git', [...GIT, 'show', `${headSha}:${p}`], { cwd: root, maxBuffer: 256 * 1024 * 1024 });
  return r.status === 0 ? createHash('sha256').update(r.stdout).digest('hex') : undefined;
};
// R28: a file is synthetic when its folder's MANIFEST at the reviewed head lists it with the sha256 of its bytes there.
const listedSynthetic = (p: string) => {
  if (!isSyntheticPath(p)) return false;
  const dir = p.slice(0, p.lastIndexOf('/'));
  const manifest = (() => { try { return manifestEntries(JSON.parse(atRef(headSha, `${dir}/MANIFEST.json`) ?? 'null')); } catch { return {}; } })();
  const listed = manifest[p.slice(dir.length + 1)];
  return listed !== undefined && listed === blobSha(p);
};

const paths = zList(git('diff', '--no-renames', '--name-only', '-z', range));
if (paths.length === 0) die(`nothing to review: ${opts.base}...${opts.head} changes no file`);
const refused = refusals(paths, git(...DIFF), listedSynthetic);
if (refused.length) die(`review:codex REFUSED, nothing was sent:\n${refused.map((r) => `- ${r}`).join('\n')}`);

// Every file at the head as path → blob, so a copy of a withheld file is withheld too (T57 X4-4).
const blobsAtHead = Object.fromEntries(zList(git('ls-tree', '-r', '-z', headSha)).flatMap((e) => {
  const m = /^\d+ blob ([0-9a-f]+)\t(.+)$/s.exec(e);
  return m ? [[m[2], m[1]]] : [];
}));
const { sent, withheld } = splitSent(paths, renamesFrom(git('diff', '-M', '--name-status', '-z', range)), blobsAtHead);
const diff = sent.length ? git(...DIFF, '--', ...sent) : '';

const messages = git('log', '--format=%B%x1e', `${baseSha}..${headSha}`).split('\x1e').map((m) => m.trim()).filter(Boolean);
const tasks = tasksIn(messages);
const todos = zList(git('ls-tree', '-z', '--name-only', headSha, 'tasks/')).filter((f) => f.endsWith('.md')).map((f) => atRef(headSha, f) ?? '');
const entryOf = (t: string) => todos.map((todo) => taskBlock(todo, t)).find(Boolean);
const acs = tasks.flatMap((t) => entryOf(t) ?? []);
const missing = tasks.filter((t) => !entryOf(t));
const evidence = tasks.flatMap((t) => { const text = atRef(headSha, `qa/evidence/${t}.yaml`); return text ? [{ task: t, text }] : []; });
const claude = atRef(headSha, 'CLAUDE.md') ?? '';
const rules = ['Non-negotiables', 'Rules and enforcers'].flatMap((t) => section(claude, t)?.replace(/^## /, '### ') ?? []).join('\n\n')
  || 'CLAUDE.md has no Non-negotiables or Rules and enforcers section at this commit.';

const r = latestReport(root);
const report = !r ? 'No verify report.'
  : `npm run verify ${r.ok ? 'PASS' : 'FAIL'} at ${r.sha}${r.dirty ? ' (dirty tree)' : ''}${r.sha === headSha ? '' : ` (not the reviewed head ${headSha})`}`;

// The brief as committed at HEAD: an uncommitted edit is neither reviewed nor sent.
const brief = atRef('HEAD', 'qa/prompts/review.md') ?? die('qa/prompts/review.md is not committed at HEAD');
const rangeText = `${opts.base}...${opts.head} = ${baseSha.slice(0, 7)}...${headSha.slice(0, 7)}, ${messages.length} commits, ${paths.length} files`;
const prompt = buildPrompt({ brief, range: rangeText, rules, acs, missing, evidence, report, diff, withheld });
const last = promptRefusals(prompt);
if (last.length) die(`review:codex REFUSED, nothing was sent:\n${last.map((x) => `- ${x}`).join('\n')}`);
const promptKb = Math.ceil(Buffer.byteLength(prompt) / 1024);
if (promptKb > opts.maxKb) die(`the prompt is ${promptKb} KB, over --max-kb ${opts.maxKb}: review a narrower range (a task's commits) or raise --max-kb`);
// Exit only once stdout has drained: a pipe to a slow reader took 64 KB and lost the rest (T57 X4-5).
if (opts.promptOnly) {
  await new Promise<void>((done, fail) => process.stdout.write(prompt, (e) => (e ? fail(e) : done())));
  process.exit(0);
}

// `codex` on PATH can be a broken npm shim; CODEX_BIN, then PATH, then the standalone install.
const codex = [process.env.CODEX_BIN, 'codex', join(homedir(), '.local', 'bin', 'codex')]
  .filter((c): c is string => Boolean(c)).find((c) => run(c, ['--version']).status === 0)
  ?? die('codex not found or not working: install it or set CODEX_BIN');
const tool = run(codex, ['--version']).stdout.trim();

const work = mkdtempSync(join(tmpdir(), 'review-codex-'));
const replyFile = join(work, 'reply.md');
console.error(`review:codex: ${rangeText}, prompt ${promptKb} KB, ${withheld.length} withheld; running ${tool} in an empty folder…`);
const res = spawnSync(codex, ['exec', '--skip-git-repo-check', '--ephemeral', '-s', 'read-only', '-C', work, '-o', replyFile, '-'],
  { input: prompt, encoding: 'utf8', stdio: ['pipe', 'ignore', 'inherit'], timeout: 45 * 60 * 1000 });
const reply = res.status === 0 ? (() => { try { return readFileSync(replyFile, 'utf8'); } catch { return ''; } })() : '';
rmSync(work, { recursive: true, force: true });
if (res.status !== 0) die(`codex exec failed (exit ${res.status ?? res.signal}); nothing saved`);

const doc = (() => {
  try {
    return reviewDocument({
      range: rangeText, branch: git('rev-parse', '--abbrev-ref', 'HEAD').trim(), tool, at: new Date().toISOString(),
      briefSha: createHash('sha256').update(brief).digest('hex').slice(0, 12), tasks, promptKb, withheld: withheld.length, reply,
    });
  } catch (e) { return die((e as Error).message); }
})();
// A rename replaces the directory entry: it never writes through a hard link or a symlink swapped in meanwhile.
checkOut();
const tmp = `${outPath}.${process.pid}.tmp`;
writeFileSync(tmp, doc, { flag: 'wx' });
renameSync(tmp, outPath);
console.log(`review:codex: saved ${out}`);
