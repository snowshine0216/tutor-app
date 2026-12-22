// Pure classifier for one-way doors (docs/SPEC-qa.md Rule 4). Used by the Claude PreToolUse hook and the git pre-commit hook.
import { parse } from '@babel/parser';
import { classifyCommand, type Decision } from './commands';
import { resolveTarget, type CanonicalTarget } from './paths';
import { touchesData, isEnvFile } from './path-rules';
export { isEnvFile } from './path-rules';

export { classifyCommand, type Decision, type Verdict } from './commands';

// The hook's stdin as Claude Code sends it (code.claude.com/docs/en/hooks.md, PreToolUse).
export type ToolUse = { tool_name?: string; tool_input?: { command?: string; file_path?: string; notebook_path?: string }; permission_mode?: string; cwd?: string };
const CANNOT_ASK = ['bypassPermissions', 'dontAsk', 'auto'];
const FILE_TOOLS = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'];
const G1_FILE: Decision = { decision: 'deny', rule: 'G1', reason: "backend/data is the child's live history and photos. Agents never write there; the parent does data changes by hand." };
const G7_FILE: Decision = { decision: 'deny', rule: 'G7', reason: '.env holds the keys, and ALLOW_SPEND must never be set there. Agents never edit it; the parent does.' };

// In a mode that auto-approves, "ask" would silently pass (seen in T41), so it is escalated to deny and the parent runs it.
const escalate = (d: Decision, mode: string | undefined): Decision =>
  d.decision === 'ask' && CANNOT_ASK.includes(mode ?? '')
    ? { ...d, decision: 'deny', reason: `${d.reason} This session cannot ask, so it is blocked: the parent runs it with ! in the prompt.` }
    : d;

const G8_FILE: Decision = { decision: 'deny', rule: 'G8', reason: 'This path goes through a symlink chain that cannot be fully resolved (too many hops, a loop, or a link dangling outside the repo), so its real target is unknown. Write to a real file inside the repo.' };
const ALLOW: Decision = { decision: 'allow' };
const byPath = (p: string): Decision => (touchesData(p) ? G1_FILE : isEnvFile(p) ? G7_FILE : ALLOW);

// T107 review #10, N8: the logical spelling and the physical target are both classified; the most restrictive wins, and a
// link that cannot be resolved is denied (G8) because its target is unknown. Context delivery never runs before this.
const classifyFile = (t: CanonicalTarget): Decision => {
  return [byPath(t.logical), byPath(t.physical), t.unresolved ? G8_FILE : ALLOW].find((d) => d.decision !== 'allow') ?? ALLOW;
};

export const classifyToolUse = (u: ToolUse, root?: string): Decision => {
  if (u.tool_name === 'Bash') return escalate(classifyCommand(u.tool_input?.command ?? '', u.cwd), u.permission_mode);
  if (!FILE_TOOLS.includes(u.tool_name ?? '')) return ALLOW;
  const raw = u.tool_input?.file_path ?? u.tool_input?.notebook_path ?? '';
  return raw ? classifyFile(resolveTarget(raw, u.cwd ?? root ?? process.cwd(), root)) : ALLOW;
};

type Line = { path: string; text: string };
// manifests: staged MANIFEST.json of each synthetic folder (file → sha256); blobSha: sha256 of each staged media file there.
export type Staged = {
  paths: readonly string[]; deleted: readonly string[]; added: readonly Line[]; removed: readonly Line[];
  manifests?: Readonly<Record<string, Readonly<Record<string, string>>>>; blobSha?: Readonly<Record<string, string>>;
  /** sha256 of what the folder's generator writes for each staged synthetic media path (QD16); absent = not written. */
  regenerated?: Readonly<Record<string, string>>;
  /** Guard declarations or change entries the staged files remove or edit (guards/drift.ts). */
  drifted?: readonly { path: string; what: string }[];
};
export type StagedFinding = { rule: string; path?: string; reason: string };

const SYNTHETIC_DIRS = ['qa/fixtures/', 'qa/evals/grading/synthetic/'];
export const MEDIA = /\.(png|jpe?g|heic|heif|webp|avif|gif|bmp|tiff?|pdf|wav|aiff?|mp3|m4a|aac|ogg|opus|flac|mp4|m4v|mov|webm|3gp)$/i;
// A long payload on the line, or a literal prefix whose string is cut and concatenated or runs to the end of the line
// (an image split over lines, T57 X4-2). A template that builds one (`data:image/${mime};base64,${b64}`) is not.
export const PASTED_IMAGE = /data:image\/[a-z0-9+.-]+(?:;[a-z0-9-]+=[^;,]*)*;base64,(?:[A-Za-z0-9+/]{100,}|[A-Za-z0-9+/]*['"`]\s*\+|[A-Za-z0-9+/]*\s*$)/i;
export const isSyntheticPath = (p: string) => SYNTHETIC_DIRS.some((d) => p.startsWith(d));
// QD16: the generator of each synthetic folder is fixed here, so a MANIFEST cannot name a different one.
const GENERATORS: Readonly<Record<string, string>> = {
  'qa/fixtures/images': 'qa/fixtures/make-images.py',
  'qa/fixtures/audio': 'qa/fixtures/make-audio.py',
  'qa/evals/grading/synthetic': 'qa/evals/grading/make-set.py',
};
export const generatorFor = (p: string): string | undefined => GENERATORS[p.slice(0, p.lastIndexOf('/'))];
type ManifestEntry = { file: string; sha256: string };
// A synthetic folder's MANIFEST.json lists its files under "images" (worksheets) or "files" (audio), file → sha256.
export const manifestEntries = (m: unknown): Record<string, string> => {
  const j = (m ?? {}) as { images?: ManifestEntry[]; files?: ManifestEntry[] };
  return Object.fromEntries([...(j.images ?? []), ...(j.files ?? [])].map((e) => [e.file, e.sha256]));
};
export const DATA_FILE = /\.(sqlite|db)(-wal|-shm|-journal)?$/i;
const GATE_FILE = (p: string) => p.startsWith('qa/evals/baselines/') || p === 'qa/src/evals/gates.ts';
// T54 Codex review #4: project-format keys (sk-proj-…) and quoted JSON names ("X_API_KEY": "…") count too.
export const KEY_VALUE = /\bsk-[A-Za-z0-9_-]{20,}|(API_KEY|TOKEN|SECRET)['"]?\s*[=:]\s*['"]?[A-Za-z0-9_-]{16,}/;
// Round 2 #2: a lowercase name counts when its value is a quoted opaque string, so code like `token = makeToken()` does not.
export const QUOTED_KEY = /(?:api[_-]?key|secret|token)['"]?\s*[=:]\s*['"][A-Za-z0-9_-]{16,}['"]/i;
// Round 3 #1: unquoted too (YAML), when the value mixes letters and digits, so identifiers like accessTokenFromHeader do not.
// A SCREAMING_SNAKE constant and a code identifier followed by `;` are names, not values (T57 C4-4).
export const BARE_KEY = /(?:api[_-]?key|secret|token)['"]?\s*[=:]\s*(?!(?-i:[A-Z0-9]+(?:_[A-Z0-9]+)+)(?![A-Za-z0-9_-]))(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{20,}(?![A-Za-z0-9_(;-])/i;
// T57 X4-1: an opaque credential in an Authorization header, whatever its prefix; `Bearer ${key}` is a template.
export const BEARER_KEY = /\bBearer\s+(?=[A-Za-z0-9._~+/-]*\d)[A-Za-z0-9._~+/-]{20,}=*(?![A-Za-z0-9._~+/$-])/;
export const looksLikeKey = (text: string) => KEY_VALUE.test(text) || QUOTED_KEY.test(text) || BARE_KEY.test(text) || BEARER_KEY.test(text);
const LEDGER_ROW = /^\|\s*(R\d+)\s*\|/;
const rowId = (line: Line) => line.text.match(LEDGER_ROW)?.[1];
// A row whose id comes back in the same file was edited in place; C5 still checks its enforcer (review #6).
const deletedRows = (s: Staged) => {
  const kept = new Set(s.added.flatMap((l) => { const id = rowId(l); return id ? [`${l.path}#${id}`] : []; }));
  return s.removed.filter((l) => { const id = rowId(l); return id !== undefined && !kept.has(`${l.path}#${id}`); });
};
// An exception marker (the form checks/index.ts honours) silences a check. The checks' own tests hold markers as fixtures.
const ALLOW_MARKER = /qa-allow\(C\d+\):/;
const addedExceptions = (s: Staged) => s.added.filter(({ path, text }) => {
  if (!ALLOW_MARKER.test(text)) return false;
  if (!/^qa\/src\/checks\/.*\.test\.ts$/.test(path)) return true;
  try {
    const ast = parse(text, { plugins: ['typescript'], sourceType: 'module' });
    return ast.comments?.some(c => ALLOW_MARKER.test(c.value));
  } catch {
    // Incomplete diff fragments cannot prove that a marker is fixture data.
    return true;
  }
});

const S1 = 'Photos, audio and PDFs may show the child or her handwriting. Only synthetic files under qa/fixtures/ or qa/evals/grading/synthetic/ are committed.';
const S1_MANIFEST = 'A media file in a synthetic folder must be listed, with its sha256, in that folder\'s MANIFEST.json, written by the generator (review #13). Run the generator again, or move a real photo out.';
const dirOf = (p: string) => p.slice(0, p.lastIndexOf('/'));
// Review #13: the folder alone does not make a file synthetic; its generator's manifest does.
const unlistedSynthetic = (s: Staged, p: string) => {
  const listed = s.manifests?.[dirOf(p)]?.[p.slice(dirOf(p).length + 1)];
  return listed === undefined || listed !== s.blobSha?.[p];
};
const S1_REGEN = 'A synthetic media file must be exactly what its folder\'s generator writes (QD16): the hook ran the generator and the bytes differ, or it wrote no such file. A MANIFEST entry alone does not make a file synthetic.';
const notRegenerated = (s: Staged, p: string) => s.regenerated?.[p] === undefined || s.regenerated[p] !== s.blobSha?.[p];
const syntheticFinding = (s: Staged, p: string): StagedFinding[] => {
  if (unlistedSynthetic(s, p)) return [{ rule: 'S1', path: p, reason: S1_MANIFEST }];
  return notRegenerated(s, p) ? [{ rule: 'S1', path: p, reason: S1_REGEN }] : [];
};
const S2 = 'The DB, backend/data and .env never enter git (her history, her photos, the keys).';
const S3 = 'This line looks like a real key. Keys live only in .env.';
const S4 = 'Changing a baseline, a gate, a check, a correction guard or row, or adding a qa-allow exception moves the goalposts. The parent commits it with QA_APPROVED_GATE_CHANGE=1.';

const pathFinding = (p: string): StagedFinding | null => {
  if (MEDIA.test(p) && !isSyntheticPath(p)) return { rule: 'S1', path: p, reason: S1 };
  if (touchesData(p) || DATA_FILE.test(p) || isEnvFile(p)) return { rule: 'S2', path: p, reason: S2 };
  if (GATE_FILE(p)) return { rule: 'S4', path: p, reason: S4 };
  return null;
};

export const classifyStaged = (s: Staged, approved: boolean): StagedFinding[] => {
  const all: StagedFinding[] = [
    ...s.paths.flatMap((p) => { const f = pathFinding(p); return f ? [f] : []; }),
    ...s.deleted.filter((p) => p.startsWith('qa/src/checks/')).map((p) => ({ rule: 'S4', path: p, reason: S4 })),
    ...s.paths.filter((p) => MEDIA.test(p) && isSyntheticPath(p)).flatMap((p) => syntheticFinding(s, p)),
    ...s.added.filter((l) => PASTED_IMAGE.test(l.text)).map((l) => ({ rule: 'S1', path: l.path, reason: S1 })),
    ...s.added.filter((l) => looksLikeKey(l.text)).map((l) => ({ rule: 'S3', path: l.path, reason: S3 })),
    ...deletedRows(s).map((l) => ({ rule: 'S4', path: l.path, reason: S4 })),
    ...addedExceptions(s).map((l) => ({ rule: 'S4', path: l.path, reason: S4 })),
    ...(s.drifted ?? []).map((d) => ({ rule: 'S4', path: d.path, reason: `${S4} This commit ${d.what}.` })),
  ];
  return approved ? all.filter((f) => f.rule !== 'S4') : all;
};
