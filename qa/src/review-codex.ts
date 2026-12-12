// Pure: what `npm run review:codex` may send to Codex and the prompt it sends (docs/SPEC-qa.md Rule 3, Q7). Codex sees
// code and synthetic fixtures only: never her photos, the DB, backend/data or keys, and not the builder's summary.
import { DATA_FILE, isEnvFile, isSyntheticPath, KEY_VALUE, MEDIA, PASTED_IMAGE } from './guard';

const PRIVACY = 'Codex sees code and synthetic fixtures only (Q7); remove it from the range or review a narrower one.';

const pathRefusal = (p: string): string | null => {
  if (MEDIA.test(p) && !isSyntheticPath(p)) return `${p}: a photo, recording or PDF outside the synthetic folders may show the child. ${PRIVACY}`;
  if (p.startsWith('backend/data/') || DATA_FILE.test(p)) return `${p}: the DB and backend/data hold her history and photos. ${PRIVACY}`;
  return isEnvFile(p) ? `${p}: .env holds the keys. ${PRIVACY}` : null;
};

// Changed lines (added or removed) with the file they belong to; headers are not content.
const changedLines = (diff: string): { path: string; text: string }[] => {
  const out: { path: string; text: string }[] = [];
  let path = '';
  for (const line of diff.split('\n')) {
    const head = line.match(/^diff --git a\/(.+?) b\//);
    if (head) { path = head[1]; continue; }
    if (/^(\+\+\+|---) /.test(line)) continue;
    if (line.startsWith('+') || line.startsWith('-')) out.push({ path, text: line.slice(1) });
  }
  return out;
};

/** Every reason the range may not go to Codex; empty means it may. paths: every path the range changes. */
export const refusals = (paths: readonly string[], diff: string): string[] => {
  const lines = changedLines(diff);
  return [
    ...paths.flatMap((p) => { const r = pathRefusal(p); return r ? [r] : []; }),
    ...(/^GIT binary patch$/m.test(diff) ? [`the diff carries binary bytes (GIT binary patch). ${PRIVACY}`] : []),
    ...lines.filter((l) => PASTED_IMAGE.test(l.text)).map((l) => `${l.path}: a pasted image (data:image base64). ${PRIVACY}`),
    ...lines.filter((l) => KEY_VALUE.test(l.text)).map((l) => `${l.path}: a line that looks like a real key. Keys live only in .env.`),
  ];
};

// Recorded data (model replies, real-set baselines, the parent's labels, captured logs) and lockfiles are not code:
// they are listed by name, not sent. Generators and rubrics under qa/evals/ are code and prose, so they go.
const RECORDED_EVAL = (p: string) => p.startsWith('qa/evals/') && !/\.(py|md)$/.test(p);
export const isSentToReviewer = (p: string): boolean =>
  !RECORDED_EVAL(p) && !p.startsWith('qa/evidence/logs/') && !/(^|\/)package-lock\.json$/.test(p);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The task's block in a todo list: its "- [ ] **T<n> …" line and the indented lines under it. */
export const taskBlock = (todo: string, id: string): string | undefined => {
  const lines = todo.split('\n');
  const start = lines.findIndex((l) => new RegExp(`^- \\[[ x]\\] \\*\\*${escape(id)}\\b`).test(l));
  if (start < 0) return undefined;
  const end = lines.findIndex((l, k) => k > start && !/^\s+\S/.test(l));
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
  brief: string; range: string; rules: string; acs: readonly string[];
  evidence: readonly { task: string; text: string }[]; report: string; diff: string; withheld: readonly string[];
};

const NO_TASK = 'No task is named by the commits in this range (QD15: "type(scope): T<n> …"). Judge the diff against the project rules and its own tests.';

export const buildPrompt = (i: PromptInput): string => [
  i.brief.trimEnd(), '', '# Inputs', '',
  '## Range', i.range, '',
  '## Project rules', i.rules, '',
  '## Acceptance criteria', i.acs.length ? i.acs.join('\n\n') : NO_TASK, '',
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
