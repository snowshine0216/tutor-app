// Pure: what `npm run review:codex` may send to Codex and the prompt it sends (docs/SPEC-qa.md Rule 3, Q7). Codex sees
// code and synthetic fixtures only: never her photos, the DB, backend/data or keys, and not the builder's summary.
import { BARE_KEY, DATA_FILE, isEnvFile, isSyntheticPath, KEY_VALUE, looksLikeKey, MEDIA, PASTED_IMAGE, QUOTED_KEY } from './guard';

const PRIVACY = 'Codex sees code and synthetic fixtures only (Q7); remove it from the range or review a narrower one.';

/** Is this path a synthetic file? By default its folder; the CLI passes "listed with its sha256 in the folder's MANIFEST at head" (R28). */
export type IsSynthetic = (path: string) => boolean;

// Round 2 #7: a message never repeats a key it found, even one in a file name.
const redact = (s: string) => [KEY_VALUE, QUOTED_KEY, BARE_KEY].reduce((t, re) => t.replace(new RegExp(re.source, `g${re.flags}`), '[redacted]'), s);

const pathRefusal = (p: string, isSynthetic: IsSynthetic): string | null => {
  if (MEDIA.test(p) && !isSynthetic(p)) return `${p}: a photo, recording or PDF that is not a listed synthetic fixture may show the child. ${PRIVACY}`;
  if (p.startsWith('backend/data/') || DATA_FILE.test(p)) return `${p}: the DB and backend/data hold her history and photos. ${PRIVACY}`;
  return isEnvFile(p) ? `${p}: .env holds the keys. ${PRIVACY}` : null;
};

// Every line of the diff with the file it belongs to: context lines are sent too (T54 Codex review #2). A header whose
// path cannot be read gives '', which no rule treats as synthetic.
const fileLines = (diff: string): { path: string; text: string }[] => {
  let path = '';
  return diff.split('\n').map((text) => {
    const head = text.match(/^diff --git "?a\/(.+?)"? "?b\//) ?? text.match(/^diff --git "?([^" ]+)/);
    if (head) path = head[1];
    return { path, text };
  });
};

const BINARY = /^Binary files .+ and .+ differ$/;
const NUL = '\u0000';

/** Every reason the range may not go to Codex; empty means it may. paths: every path the range changes (renames split). */
export const refusals = (paths: readonly string[], diff: string, isSynthetic: IsSynthetic = isSyntheticPath): string[] => {
  const lines = fileLines(diff);
  return [
    ...paths.flatMap((p) => { const r = pathRefusal(p, isSynthetic); return r ? [r] : []; }),
    ...(/^GIT binary patch$/m.test(diff) ? [`the diff carries binary bytes (GIT binary patch). ${PRIVACY}`] : []),
    ...(diff.includes(NUL) ? [`the diff carries a NUL byte (binary content shown as text). ${PRIVACY}`] : []),
    ...(diff.includes('\uFFFD') ? [`the diff carries bytes that are not UTF-8 text (binary content shown as text). ${PRIVACY}`] : []),
    ...lines.filter((l) => BINARY.test(l.text) && !isSynthetic(l.path)).map((l) => `${l.path || '(unreadable path)'}: a binary file that is not a listed synthetic fixture may be a photo. ${PRIVACY}`),
    ...lines.filter((l) => PASTED_IMAGE.test(l.text)).map((l) => `${l.path}: a pasted image (data:image base64). ${PRIVACY}`),
    ...lines.filter((l) => looksLikeKey(l.text)).map((l) => `${l.path}: a line that looks like a real key. Keys live only in .env.`),
  ].map(redact);
};

/** The last screen, over exactly what is sent: the brief, rules, task entries, evidence and diff (T54 Codex review #3). */
export const promptRefusals = (prompt: string): string[] =>
  prompt.split('\n').flatMap((text, k) => {
    if (text.includes(NUL)) return [`line ${k + 1} of the prompt: a NUL byte. ${PRIVACY}`];
    if (PASTED_IMAGE.test(text)) return [`line ${k + 1} of the prompt: a pasted image (data:image base64). ${PRIVACY}`];
    return looksLikeKey(text) ? [`line ${k + 1} of the prompt: a line that looks like a real key. Keys live only in .env.`] : [];
  });

/** stdout of a finished command, or a throw: a cut-off output (ENOBUFS, a signal) must never be screened as if whole (#7). */
export const checked = (r: { status: number | null; stdout: string; stderr?: string; error?: Error }, what: string): string => {
  if (r.error) throw new Error(`${what} failed: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${what} failed (exit ${r.status}): ${(r.stderr ?? '').trim()}`);
  return r.stdout;
};

// Recorded data (model replies, real-set baselines, the parent's labels, captured logs) and lockfiles are not code:
// they are listed by name, not sent. Generators and rubrics under qa/evals/ are code and prose, so they go.
const RECORDED_EVAL = (p: string) => p.startsWith('qa/evals/') && !/\.(py|md)$/.test(p);
const LOCKFILE = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml)$/;
export const isSentToReviewer = (p: string): boolean =>
  !RECORDED_EVAL(p) && !p.endsWith('.replies.json') && !p.startsWith('qa/evidence/logs/') && !LOCKFILE.test(p);

/** git's id of an empty file: it carries nothing, so it never ties a path to a withheld one. */
export const EMPTY_BLOB = 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391';

/**
 * Paths sent and withheld; a file renamed from a withheld path stays withheld (round 3 #5), and so does a copy of one:
 * a path whose content at the head is the same blob as any withheld file there (T57 X4-4). renames: new path → old
 * path (git -M); blobs: path → blob id for every file at the head (git ls-tree -r).
 */
export const splitSent = (paths: readonly string[], renames: Readonly<Record<string, string>>, blobs: Readonly<Record<string, string>> = {}): { sent: string[]; withheld: string[] } => {
  const withheldBlobs = new Set(Object.entries(blobs).filter(([p, b]) => !isSentToReviewer(p) && b !== EMPTY_BLOB).map(([, b]) => b));
  const copied = (p: string) => blobs[p] !== undefined && withheldBlobs.has(blobs[p]);
  const sentOk = (p: string) => isSentToReviewer(p) && (renames[p] === undefined || isSentToReviewer(renames[p])) && !copied(p);
  return { sent: paths.filter(sentOk), withheld: paths.filter((p) => !sentOk(p)) };
};

/** new path → old path, from `git diff -M --name-status -z`. */
export const renamesFrom = (z: string): Record<string, string> => {
  const f = z.split('\0');
  const out: Record<string, string> = {};
  for (let k = 0; k < f.length; k++) {
    if (/^[RC]\d*$/.test(f[k])) { out[f[k + 2]] = f[k + 1]; k += 2; } else if (f[k]) k += 1;
  }
  return out;
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The task's block in a todo list: its "- [ ] **T<n> …" line and the indented lines under it. */
export const taskBlock = (todo: string, id: string): string | undefined => {
  const lines = todo.split('\n');
  const start = lines.findIndex((l) => new RegExp(`^- \\[[ x]\\] \\*\\*${escape(id)}\\b`).test(l));
  if (start < 0) return undefined;
  const end = lines.findIndex((l, k) => k > start && l.trim() !== '' && !/^\s/.test(l));
  return lines.slice(start, end < 0 ? undefined : end).join('\n').trimEnd();
};

/** One "## <title>" section of a markdown file, up to the next "## ". */
export const section = (md: string, title: string): string | undefined => {
  const lines = md.split('\n');
  const start = lines.findIndex((l) => l.trim() === `## ${title}`);
  if (start < 0) return undefined;
  const end = lines.findIndex((l, k) => k > start && /^#{1,2} /.test(l));
  return lines.slice(start, end < 0 ? undefined : end).join('\n').trimEnd();
};

export type PromptInput = {
  brief: string; range: string; rules: string; acs: readonly string[]; missing?: readonly string[];
  evidence: readonly { task: string; text: string }[]; report: string; diff: string; withheld: readonly string[];
};

const NO_TASK = 'No task is named by the commits in this range (QD15: "type(scope): T<n> …"). Judge the diff against the project rules and its own tests.';

const acsSection = (i: PromptInput): string[] => {
  const missing = (i.missing ?? []).map((t) => `${t}: named by a commit, but no entry in tasks/ at the reviewed head. Ask for its ACs.`);
  return i.acs.length || missing.length ? [...i.acs, ...missing].join('\n\n').split('\n') : [NO_TASK];
};

export const buildPrompt = (i: PromptInput): string => [
  i.brief.trimEnd(), '', '# Inputs', '',
  '## Range', i.range, '',
  '## Project rules', i.rules, '',
  '## Acceptance criteria', ...acsSection(i), '',
  '## Evidence', ...(i.evidence.length ? i.evidence.flatMap((e) => [`### qa/evidence/${e.task}.yaml`, '```yaml', e.text.trimEnd(), '```']) : ['None.']), '',
  '## Verify report', i.report, '',
  '## Withheld from this diff', i.withheld.length ? i.withheld.map((p) => `- ${p}`).join('\n') : 'Nothing.', '',
  '## Diff', '```diff', i.diff.trimEnd(), '```', '',
].join('\n');

export type ReviewArgs =
  | { ok: true; base: string; head: string; out?: string; promptOnly: boolean; maxKb: number }
  | { ok: false; error: string };

const USAGE = 'usage: npm run review:codex -- [base=origin/main] [--head <ref>] [--out qa/reviews/<name>.md] [--prompt-only] [--max-kb <n>]';
const fail = (why: string): ReviewArgs => ({ ok: false, error: `${why}\n${USAGE}` });
const insideReviews = (p: string) => p.startsWith('qa/reviews/') && !p.split('/').includes('..') && p.endsWith('.md');

export const parseReviewArgs = (argv: readonly string[]): ReviewArgs => {
  const opts = { base: '', head: 'HEAD', out: undefined as string | undefined, promptOnly: false, maxKb: 1024 };
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    const value = () => argv[++k];
    if (a === '--prompt-only') { opts.promptOnly = true; continue; }
    if (a === '--head' || a === '--out' || a === '--max-kb') {
      const v = value();
      if (v === undefined || v.startsWith('--')) return fail(`${a} needs a value`);
      if (a === '--head') opts.head = v;
      if (a === '--out') opts.out = v;
      if (a === '--max-kb') opts.maxKb = Number(v);
      continue;
    }
    if (a.startsWith('-')) return fail(`unknown flag ${a}`);
    if (opts.base) return fail(`one base only (got ${opts.base} and ${a})`);
    opts.base = a;
  }
  if (!(Number.isFinite(opts.maxKb) && opts.maxKb > 0)) return fail('--max-kb must be a positive number');
  if (opts.out !== undefined && !insideReviews(opts.out)) return fail('--out must be a .md file inside qa/reviews/');
  const { out, ...rest } = opts;
  return { ok: true, ...rest, base: opts.base || 'origin/main', ...(out ? { out } : {}) };
};

export const reviewFileName = (branch: string): string => `qa/reviews/${branch.replace(/[^A-Za-z0-9._-]+/g, '-')}-codex.md`;

export type ReviewDoc = {
  range: string; branch: string; tool: string; at: string; briefSha: string;
  tasks: readonly string[]; promptKb: number; withheld: number; reply: string;
};

export const reviewDocument = (d: ReviewDoc): string => {
  if (!d.reply.trim()) throw new Error('the reviewer returned an empty reply; nothing saved');
  return [
    `# Codex review: ${d.range}`, '',
    `- branch: ${d.branch}`, `- tool: ${d.tool}`, `- at: ${d.at}`, `- brief: qa/prompts/review.md (sha256 ${d.briefSha})`,
    `- tasks: ${d.tasks.join(', ') || 'none named'}`, `- prompt: ${d.promptKb} KB`, `- withheld: ${d.withheld} paths`, '',
    d.reply.trim(), '',
  ].join('\n');
};
