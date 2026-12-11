// Pure: decide whether a task is proven (docs/SPEC-qa.md Rule 1): right kind, existing, and fresh evidence.
export type Kind = 'unit' | 'api' | 'ui' | 'eval' | 'review' | 'human';
export type Ac = { id: string; text: string; kind: Kind; evidence: readonly string[] };
export type EvidenceFile = { task: string; acs: readonly Ac[] };
export type RunReport = { sha: string; dirty: boolean; ok: boolean };
export type JudgeInput = {
  file: EvidenceFile;
  headSha: string;
  treeClean: boolean;
  report: RunReport | undefined;
  taskPaths: readonly string[];
  read: (path: string) => string | undefined;
};
export type Verdict = { ok: boolean; problems: string[]; forParent: string[] };

const PROVES: Record<Kind, readonly string[]> = {
  unit: ['test'], api: ['log'], ui: ['screenshot', 'video'], eval: ['eval'], review: ['review'], human: [],
};
// Changing these changes what the model does, so the task must show an eval (spec Rule 1, path rule).
export const EVAL_PATHS = ['backend/src/brain/prompts.ts', 'backend/src/brain/parse.ts', 'backend/src/brain/effort.ts', 'backend/src/brain/defaults.ts', 'backend/src/voice/persona.ts'];

const reportProblems = (i: JudgeInput): string[] => {
  if (!i.treeClean) return ['commit your changes first, then run npm run verify'];
  if (!i.report) return ['no verify report: run npm run verify on the committed tree'];
  if (i.report.dirty) return ['the verify report came from a tree with uncommitted changes; run npm run verify again'];
  if (i.report.sha !== i.headSha) return [`stale report: verify ran on ${i.report.sha}, HEAD is ${i.headSha}; run npm run verify again`];
  return i.report.ok ? [] : ['the verify report did not pass'];
};

const refProblem = (ac: Ac, ref: string, read: JudgeInput['read']): string | null => {
  const m = ref.match(/^(\w+):\s*(.+)$/);
  if (!m) return `${ac.id}: cannot read evidence "${ref}" (use <type>: <path>)`;
  const [, type, rest] = m;
  if (!PROVES[ac.kind].includes(type)) return `${ac.id}: "${type}" evidence cannot prove a ${ac.kind} AC (use ${PROVES[ac.kind].join(', ')})`;
  if (type === 'test') {
    const [path, name = ''] = rest.split('::').map((x) => x.trim());
    if (!name) return `${ac.id}: name the test (test: <file> :: <test name>)`;
    return read(path)?.includes(name) ? null : `${ac.id}: test "${name}" not found in ${path}`;
  }
  return read(rest.trim()) !== undefined ? null : `${ac.id}: ${type} ${rest.trim()} does not exist`;
};

const acProblems = (ac: Ac, read: JudgeInput['read']): string[] => {
  if (!Object.hasOwn(PROVES, ac.kind)) return [`${ac.id}: unknown kind "${ac.kind}" (use ${Object.keys(PROVES).join(', ')})`];
  if (ac.kind === 'human') return [];
  if (ac.evidence.length === 0) return [`${ac.id}: no evidence`];
  return ac.evidence.flatMap((ref) => { const p = refProblem(ac, ref, read); return p ? [p] : []; });
};

const pathRule = (i: JudgeInput): string[] => {
  const touched = i.taskPaths.filter((p) => EVAL_PATHS.includes(p));
  const hasEval = i.file.acs.some((ac) => ac.kind === 'eval');
  return touched.length && !hasEval ? [`add an AC with eval evidence: this task changed ${touched.join(', ')}, which changes what the model does`] : [];
};

const NO_AGENT_AC = 'no agent-provable AC: a task needs at least one AC that is not human';

export const judge = (i: JudgeInput): Verdict => {
  const agentAcs = i.file.acs.filter((ac) => ac.kind !== 'human');
  const problems = [...reportProblems(i), ...(agentAcs.length ? [] : [NO_AGENT_AC]), ...i.file.acs.flatMap((ac) => acProblems(ac, i.read)), ...pathRule(i)];
  return { ok: problems.length === 0, problems, forParent: i.file.acs.filter((ac) => ac.kind === 'human').map((ac) => `${ac.id} ${ac.text}`) };
};
