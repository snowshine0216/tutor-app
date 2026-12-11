// Pure classifier for one-way doors (docs/SPEC-qa.md Rule 4). Used by the Claude PreToolUse hook and the git pre-commit hook.
export type Verdict = 'allow' | 'ask' | 'deny';
export type Decision = { decision: Verdict; rule?: string; reason?: string };

type CommandRule = { rule: string; decision: Exclude<Verdict, 'allow'>; quoted: boolean; matches: (cmd: string) => boolean; reason: string };

// Rules that look inside quotes (SQL, paths) see the raw command; the rest ignore quoted text such as commit messages.
const unquote = (cmd: string) => cmd.replace(/'[^']*'|"[^"]*"/g, '""');

const touchesData = (c: string) => /backend\/data/i.test(c);
const destroys = (c: string) =>
  /\b(rm|mv|cp|tee|rsync|dd|install|ln|truncate|shred|unlink)\b/.test(c) || /\bfind\b.*\s-delete\b/.test(c) || />\s*\S*backend\/data/i.test(c) ||
  (/\bsqlite3\b/.test(c) && !/-readonly\b/.test(c)) || /\b(DELETE\s+FROM|UPDATE\s+\w+\s+SET|DROP\s+TABLE|INSERT\s+INTO|REPLACE\s+INTO)\b/i.test(c);
// git clean with -x/-X deletes ignored files, and backend/data is ignored: it wipes the live data from any path.
const cleansIgnored = (c: string) => /\bgit\b[^|;&]*\bclean\b[^|;&]*\s-[a-zA-Z]*[xX]/.test(c);
const PAID_ROUTE = /\/api\/(grade|regrade|explain|practice|speak|lab\/run|settings\/ping|trace\/\d+\/replay)\b/;

const COMMAND_RULES: readonly CommandRule[] = [
  { rule: 'G1', decision: 'deny', quoted: true, matches: (c) => (touchesData(c) && destroys(c)) || cleansIgnored(c),
    reason: "backend/data is the child's live history and photos. Use a temp dataDir (testConfig(), qa/e2e/server.ts); the parent does data changes by hand, after a backup. If the text is file content (a test fixture), write it with the Edit or Write tool, not a shell heredoc." },
  { rule: 'G2', decision: 'deny', quoted: true, matches: (c) => /QA_APPROVED_GATE_CHANGE\s*=/.test(c),
    reason: 'Only the parent approves a gate, baseline or check change. Ask the parent to commit it from their own terminal.' },
  { rule: 'G3', decision: 'deny', quoted: false, matches: (c) => /\bgit\s+push\b/.test(c) && /(\s|:)(main|trunk)(\s|$)/.test(c),
    reason: 'Never push to a protected branch. Push the feature branch and open a PR; the parent merges.' },
  { rule: 'G4', decision: 'deny', quoted: false,
    matches: (c) => /--no-verify\b/.test(c) || /\bgit\s+commit\b.*\s-n\b/.test(c) || /core\.hooksPath(=|\s+)(?!\.githooks\b)[^\s&|;]/.test(c),
    reason: 'Do not bypass the pre-commit guard. Fix what it reports, or ask the parent.' },
  { rule: 'G5', decision: 'ask', quoted: false,
    matches: (c) => /\b(ALLOW_SPEND|LIVE)=1\b/.test(c) || /\b(test:live|voice:spike)\b/.test(c) || /--mode\s+live\b/.test(c) ||
      /\s--live\b/.test(c) || (/\bcurl\b/.test(c) && PAID_ROUTE.test(c)),
    reason: 'This spends money on model or voice calls. State the expected cost and get the parent’s OK first.' },
  { rule: 'G6', decision: 'ask', quoted: false,
    matches: (c) => /\bgh\s+pr\s+merge\b/.test(c) || /\bnpm\s+publish\b/.test(c) || (/\bgit\s+push\b/.test(c) && /\s(--force(-with-lease)?|-f)\b/.test(c)),
    reason: 'Merging, publishing or force-pushing needs the parent’s explicit go-ahead.' },
];

export const classifyCommand = (cmd: string): Decision => {
  const hit = COMMAND_RULES.find((r) => r.matches(r.quoted ? cmd : unquote(cmd)));
  return hit ? { decision: hit.decision, rule: hit.rule, reason: hit.reason } : { decision: 'allow' };
};

// The hook's stdin as Claude Code sends it (code.claude.com/docs/en/hooks.md, PreToolUse).
export type ToolUse = { tool_name?: string; tool_input?: { command?: string; file_path?: string; notebook_path?: string }; permission_mode?: string };
const CANNOT_ASK = ['bypassPermissions', 'dontAsk', 'auto'];
const FILE_TOOLS = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'];
const G1_FILE: Decision = { decision: 'deny', rule: 'G1', reason: "backend/data is the child's live history and photos. Agents never write there; the parent does data changes by hand." };

// In a mode that auto-approves, "ask" would silently pass (seen in T41), so it is escalated to deny and the parent runs it.
const escalate = (d: Decision, mode: string | undefined): Decision =>
  d.decision === 'ask' && CANNOT_ASK.includes(mode ?? '')
    ? { ...d, decision: 'deny', reason: `${d.reason} This session cannot ask, so it is blocked: the parent runs it with ! in the prompt.` }
    : d;

export const classifyToolUse = (u: ToolUse): Decision => {
  if (u.tool_name === 'Bash') return escalate(classifyCommand(u.tool_input?.command ?? ''), u.permission_mode);
  const path = u.tool_input?.file_path ?? u.tool_input?.notebook_path ?? '';
  return FILE_TOOLS.includes(u.tool_name ?? '') && touchesData(path) ? G1_FILE : { decision: 'allow' };
};

type Line = { path: string; text: string };
export type Staged = { paths: readonly string[]; deleted: readonly string[]; added: readonly Line[]; removed: readonly Line[] };
export type StagedFinding = { rule: string; path?: string; reason: string };

const SYNTHETIC_DIRS = ['qa/fixtures/', 'qa/evals/grading/synthetic/'];
const MEDIA = /\.(png|jpe?g|heic|heif|webp|gif|bmp|tiff?|pdf|wav|aiff?|mp3|m4a|mp4|mov)$/i;
const DATA_FILE = /\.(sqlite|db)(-wal|-shm|-journal)?$/i;
const isEnvFile = (p: string) => { const name = p.split('/').pop() ?? ''; return /^\.env(\..+)?$/.test(name) && name !== '.env.example'; };
const GATE_FILE = (p: string) => p.startsWith('qa/evals/baselines/') || p === 'qa/src/evals/gates.ts';
const KEY_VALUE = /\bsk-[A-Za-z0-9]{20,}|(API_KEY|TOKEN|SECRET)\s*[=:]\s*['"]?[A-Za-z0-9_-]{16,}/;
const LEDGER_ROW = /^\|\s*(R\d+)\s*\|/;
const rowId = (line: Line) => line.text.match(LEDGER_ROW)?.[1];
// A row whose id is still present in the added lines was edited in place; C5 still checks its enforcer.
const deletedRows = (s: Staged) => {
  const kept = new Set(s.added.map(rowId).filter(Boolean));
  return s.removed.filter((l) => { const id = rowId(l); return id !== undefined && !kept.has(id); });
};

const S1 = 'Photos, audio and PDFs may show the child or her handwriting. Only synthetic files under qa/fixtures/ or qa/evals/grading/synthetic/ are committed.';
const S2 = 'The DB, backend/data and .env never enter git (her history, her photos, the keys).';
const S3 = 'This line looks like a real key. Keys live only in .env.';
const S4 = 'Changing a baseline, a gate, a check, or a correction row moves the goalposts. The parent commits it with QA_APPROVED_GATE_CHANGE=1.';

const pathFinding = (p: string): StagedFinding | null => {
  if (MEDIA.test(p) && !SYNTHETIC_DIRS.some((d) => p.startsWith(d))) return { rule: 'S1', path: p, reason: S1 };
  if (p.startsWith('backend/data/') || DATA_FILE.test(p) || isEnvFile(p)) return { rule: 'S2', path: p, reason: S2 };
  if (GATE_FILE(p)) return { rule: 'S4', path: p, reason: S4 };
  return null;
};

export const classifyStaged = (s: Staged, approved: boolean): StagedFinding[] => {
  const all: StagedFinding[] = [
    ...s.paths.flatMap((p) => { const f = pathFinding(p); return f ? [f] : []; }),
    ...s.deleted.filter((p) => p.startsWith('qa/src/checks/')).map((p) => ({ rule: 'S4', path: p, reason: S4 })),
    ...s.added.filter((l) => KEY_VALUE.test(l.text)).map((l) => ({ rule: 'S3', path: l.path, reason: S3 })),
    ...deletedRows(s).map((l) => ({ rule: 'S4', path: l.path, reason: S4 })),
  ];
  return approved ? all.filter((f) => f.rule !== 'S4') : all;
};
