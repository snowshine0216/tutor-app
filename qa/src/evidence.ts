// Pure: decide whether a task is proven (docs/SPEC-qa.md Rule 1): right kind, existing, and fresh evidence.
import type { Journey } from './journeys';

export type Kind = 'unit' | 'api' | 'ui' | 'eval' | 'review' | 'human';
export type Ac = { id: string; text: string; kind: Kind; evidence: readonly string[] };
export type EvidenceFile = { task: string; since?: string; acs: readonly Ac[] };
export type RunReport = { sha: string; dirty: boolean; ok: boolean; journeys?: readonly Journey[] };
export type TestRow = { file: string; name: string; status: string };
export type DiffLine = { path: string; text: string };
export type JudgeInput = {
  file: EvidenceFile;
  headSha: string;
  treeClean: boolean;
  report: RunReport | undefined;
  /** Every test of the latest verify run (vitest JSON), or undefined if the run recorded none. */
  tests: readonly TestRow[] | undefined;
  /** Paths of the task's diff (its commits and unnamed follow-ups, QD13, or `since:` to HEAD); a log goes stale when one changes again. */
  taskPaths: readonly string[];
  taskLines: readonly DiffLine[];
  /** Paths changed between a commit and HEAD; undefined if the commit is not in HEAD's history. */
  changedSince: (sha: string) => readonly string[] | undefined;
  /** The task's todo entry: found, and the proof kinds its Accept lines name (T55, P1 review #2 rest). */
  todo: { found: boolean; kinds: readonly Kind[] };
  read: (path: string) => string | undefined;
};
/** forParent: human ACs still waiting; signed: human ACs the parent signed off ("parent: <date> <what they saw>"). */
export type Verdict = { ok: boolean; problems: string[]; forParent: string[]; signed: string[] };

const PROVES: Record<Kind, readonly string[]> = {
  unit: ['test'], api: ['log'], ui: ['journey'], eval: ['eval'], review: ['review'], human: ['parent'],
};
// Changing these changes what the model does, so the task must show an eval (spec Rule 1, path rule).
export const EVAL_PATHS = ['backend/src/brain/prompts.ts', 'backend/src/brain/parse.ts', 'backend/src/brain/effort.ts', 'backend/src/brain/defaults.ts', 'backend/src/voice/persona.ts'];
const EVAL_LINE = /\bCONFIRM_BELOW\s*=/;
// Changing these changes the gate itself, so the parent reviews it (spec §6 "moving the goalposts", review #6).
// QD14 (P2 review #4): since T48 the journeys run inside verify, so they, their fixtures and the map C6 reads are the gate too.
export const HARNESS = ['qa/src/', 'qa/hooks/', '.githooks/', '.claude/settings.json', 'qa/vitest.config.ts', 'qa/e2e/', 'qa/fixtures/', '.claude/skills/verify-tutor/'];
// A committed log stays fresh while no file in the task's diff (its commits and unnamed follow-ups, QD13) changes again;
// a later task's files do not count, nor evidence and prose (P2 review #7).
// A log of the latest verify run (@run/…) is pinned to HEAD by the report checks already.
// Dependency manifests are shared by every task; their drift is covered by `npm run verify`, not by old logs (QD12).
const MANIFEST = /(^|\/)package(-lock)?\.json$/;
// A harness doc is an input (the C6 map), so it is behaviour (T57 C12-13).
const NOT_BEHAVIOUR = (p: string) => p.startsWith('qa/evidence/') || p.startsWith('qa/verdicts/') || p.startsWith('tasks/') || MANIFEST.test(p) ||
  (p.endsWith('.md') && !HARNESS.some((h) => p.startsWith(h)));

const reportProblems = (i: JudgeInput): string[] => {
  if (!i.treeClean) return ['commit your changes first, then run npm run verify'];
  if (!i.report) return ['no verify report: run npm run verify on the committed tree'];
  if (i.report.dirty) return ['the verify report came from a tree with uncommitted changes; run npm run verify again'];
  if (i.report.sha !== i.headSha) return [`stale report: verify ran on ${i.report.sha}, HEAD is ${i.headSha}; run npm run verify again`];
  if (!i.report.ok) return ['the verify report did not pass'];
  return i.tests ? [] : ['the verify run recorded no test results; run npm run verify again'];
};

// "denies %s (%s)" names every case of an it.each; vitest reports the expanded titles.
const namePattern = (fragment: string) =>
  new RegExp(fragment.split(/%[sdifjo#%]/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*'));

const testProblem = (ac: Ac, rest: string, tests: readonly TestRow[] | undefined): string | null => {
  const [path, name = ''] = rest.split('::').map((x) => x.trim());
  if (!name) return `${ac.id}: name the test (test: <file> :: <test name>)`;
  if (!tests) return null;
  const ran = tests.filter((t) => t.file === path && namePattern(name).test(t.name));
  if (ran.length === 0) return `${ac.id}: test "${name}" did not run in ${path}`;
  return ran.every((t) => t.status === 'passed') ? null : `${ac.id}: test "${name}" did not pass in this verify run`;
};

// P2 review #1: a ui AC names a step of a journey that passed in this verify run (the run verify:done requires at HEAD),
// so a screenshot can be neither stale nor from a failed run, nor just any file that exists. The step is named exactly
// (T57 C3-8): "3" must not pass on "3 readings" of another step.
const journeyProblem = (ac: Ac, rest: string, report: RunReport | undefined): string | null => {
  const [id, step = ''] = rest.split('::').map((x) => x.trim());
  if (!step) return `${ac.id}: name the step (journey: <J-id> :: <step> or video)`;
  if (!report) return null;
  const cases = (report.journeys ?? []).filter(x => x.title.startsWith(`${id} `));
  if (!cases.length) return `${ac.id}: journey ${id} did not run in this verify run`;
  const failed = cases.find(j => j.status !== 'passed');
  if (failed) return `${ac.id}: journey ${id} did not pass in this verify run (${failed.status})`;
  if (step === 'video') return cases.every(j => j.video) ? null : `${ac.id}: journey ${id} has no video in this verify run`;
  return cases.some(j => j.steps.some(x => x.name === step)) ? null : `${ac.id}: journey ${id} has no step "${step}" in this verify run`;
};

// A captured log or a run's eval.json names its commit; it goes stale when a file of the task changes after it.
const freshness = (ac: Ac, label: string, path: string, sha: string, i: JudgeInput): string | null => {
  const changed = i.changedSince(sha);
  if (!changed) return `${ac.id}: ${label} ${path} names commit ${sha}, which is not in this branch`;
  const stale = changed.filter((p) => i.taskPaths.includes(p) && !NOT_BEHAVIOUR(p));
  return stale.length ? `${ac.id}: ${label} ${path} is stale: ${stale.join(', ')} changed since ${sha}; capture it again` : null;
};

const logProblem = (ac: Ac, path: string, i: JudgeInput, label = 'log'): string | null => {
  const text = i.read(path);
  if (text === undefined) return `${ac.id}: ${label} ${path} does not exist`;
  if (path.startsWith('@run/')) return null;
  const sha = text.match(/^commit:\s*([0-9a-f]{7,40})\s*$/m)?.[1];
  if (!sha) return `${ac.id}: ${label} ${path} has no "commit: <sha>" line; capture it with npm run evidence:log`;
  if (/^dirty:\s*true\s*$/m.test(text)) return `${ac.id}: ${label} ${path} was captured on a dirty tree`;
  return freshness(ac, label, path, sha, i);
};

const runOf = (text: string): { sha?: unknown; dirty?: unknown } | null => {
  try { return JSON.parse(text) as { sha?: unknown; dirty?: unknown }; } catch { return null; }
};

// P3 review #1: eval evidence is what an eval measured at a known commit (a captured log or a run's eval.json, both
// checked for freshness), or the recorded data such a run read (qa/evals/), which alone proves nothing.
const RECORDED = (p: string) => p.startsWith('qa/evals/');
const evalProblem = (ac: Ac, path: string, i: JudgeInput): string | null => {
  const text = i.read(path);
  if (text === undefined) return `${ac.id}: eval ${path} does not exist`;
  if (/^commit:/m.test(text) || path.startsWith('@run/')) return logProblem(ac, path, i, 'eval');
  if (path.endsWith('eval.json')) {
    const run = runOf(text);
    if (typeof run?.sha !== 'string') return `${ac.id}: eval ${path} names no commit (sha)`;
    if (run.dirty !== false) return `${ac.id}: eval ${path} was run on a dirty tree`;
    return freshness(ac, 'eval', path, run.sha, i);
  }
  return RECORDED(path) ? null : `${ac.id}: eval evidence is a captured eval log (npm run evidence:log), a run's eval.json, or recorded eval data under qa/evals/; ${path} is none`;
};

const onlyRecorded = (ac: Ac): string | null =>
  ac.kind === 'eval' && ac.evidence.length > 0 && ac.evidence.every((r) => RECORDED(r.replace(/^eval:\s*/, '').trim()))
    ? `${ac.id}: name an eval log or a run's eval.json, not only recorded data` : null;

const refProblem = (ac: Ac, ref: string, i: JudgeInput): string | null => {
  const m = ref.match(/^(\w+):\s*(.+)$/);
  if (!m) return `${ac.id}: cannot read evidence "${ref}" (use <type>: <path>)`;
  const [, type, rest] = m;
  if (!PROVES[ac.kind].includes(type)) return `${ac.id}: "${type}" evidence cannot prove a ${ac.kind} AC (use ${PROVES[ac.kind].join(', ')})`;
  if (type === 'test') return testProblem(ac, rest, i.tests);
  if (type === 'log') return logProblem(ac, rest.trim(), i);
  if (type === 'journey') return journeyProblem(ac, rest, i.report);
  if (type === 'parent') return isSignOff(rest) ? null : `${ac.id}: write a sign-off as "parent: YYYY-MM-DD <what the parent saw>"`;
  if (type === 'eval') return evalProblem(ac, rest.trim(), i);
  return i.read(rest.trim()) !== undefined ? null : `${ac.id}: ${type} ${rest.trim()} does not exist`;
};

// The agent writes the sign-off on the parent's word in the session; merge:safe never treats it as enough (merge.ts).
// The date must be a real day: 2026-02-30 does not sign (T57 X12-15).
const SIGN_OFF = /^\s*(\d{4}-\d{2}-\d{2})\s+\S/;
const isRealDay = (day: string): boolean => {
  const d = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
};
const isSignOff = (rest: string): boolean => { const m = SIGN_OFF.exec(rest); return m !== null && isRealDay(m[1]); };

const acProblems = (ac: Ac, i: JudgeInput): string[] => {
  if (!Object.hasOwn(PROVES, ac.kind)) return [`${ac.id}: unknown kind "${ac.kind}" (use ${Object.keys(PROVES).join(', ')})`];
  if (ac.evidence.length === 0) return ac.kind === 'human' ? [] : [`${ac.id}: no evidence`];
  const recorded = onlyRecorded(ac);
  return [...(recorded ? [recorded] : []), ...ac.evidence.flatMap((ref) => { const p = refProblem(ac, ref, i); return p ? [p] : []; })];
};

const pathRule = (i: JudgeInput): string[] => {
  const confirmChanged = i.taskLines.some((l) => EVAL_LINE.test(l.text) && !/\.test\.tsx?$/.test(l.path));
  const touched = [...i.taskPaths.filter((p) => EVAL_PATHS.includes(p)), ...(confirmChanged ? ['CONFIRM_BELOW'] : [])];
  const hasEval = i.file.acs.some((ac) => ac.kind === 'eval');
  return touched.length && !hasEval ? [`add an AC with eval evidence: this task changed ${touched.join(', ')}, which changes what the model does`] : [];
};

const harnessRule = (i: JudgeInput): string[] => {
  const touched = i.taskPaths.filter((p) => HARNESS.some((h) => p.startsWith(h)));
  const hasHuman = i.file.acs.some((ac) => ac.kind === 'human');
  return touched.length && !hasHuman ? [`this task changed the harness (${touched.join(', ')}); add a human AC so the parent reviews the change`] : [];
};

const NO_AGENT_AC = 'no agent-provable AC: a task needs at least one AC that is not human';

const KINDS = Object.keys(PROVES) as Kind[];
// The Accept lines with their wrapped continuations: deeper-indented lines that are not a new bullet (T57 X4-6).
const indent = (l: string) => l.length - l.trimStart().length;
const acceptText = (block: string): string =>
  block.split('\n').reduce<{ bullet: number | null; parts: string[] }>((acc, l) => {
    if (/^\s*- Accept:/.test(l)) return { bullet: indent(l), parts: [...acc.parts, l] };
    const continues = acc.bullet !== null && l.trim() !== '' && indent(l) > acc.bullet && !/^\s*- /.test(l);
    return continues ? { ...acc, parts: [...acc.parts, l] } : { ...acc, bullet: null };
  }, { bullet: null, parts: [] }).parts.join(' ');

/** The proof kinds named in parentheses on a todo entry's Accept lines: "(unit)", "(api: run output)", "(human, at the PR)". */
export const acceptKinds = (block: string): Kind[] => {
  const accept = acceptText(block);
  const named = [...accept.matchAll(/\((\w+)\b/g)].map((m) => m[1] as Kind).filter((k) => KINDS.includes(k));
  return [...new Set(named)];
};

// An evidence file must not quietly drop a proof its task promised; an entry without an Accept line promises none.
const todoRule = (i: JudgeInput): string[] => {
  if (!i.todo.found) return [`${i.file.task} has no entry in tasks/: add one with its Accept lines`];
  const have = new Set(i.file.acs.map((ac) => ac.kind));
  return i.todo.kinds.filter((k) => !have.has(k))
    .map((k) => `the todo entry asks for ${k} proof, but no AC has kind ${k} (reconcile qa/evidence/${i.file.task}.yaml with its Accept lines)`);
};

export const judge = (i: JudgeInput): Verdict => {
  const agentAcs = i.file.acs.filter((ac) => ac.kind !== 'human');
  const problems = [
    ...reportProblems(i), ...(agentAcs.length ? [] : [NO_AGENT_AC]), ...i.file.acs.flatMap((ac) => acProblems(ac, i)), ...pathRule(i), ...harnessRule(i), ...todoRule(i),
  ];
  // Signed only when the sign-off itself holds: a rejected one is still waiting for the parent (T57 X12-15).
  const human = i.file.acs.filter((ac) => ac.kind === 'human');
  const isSigned = (ac: Ac) => ac.evidence.length > 0 && acProblems(ac, i).length === 0;
  return {
    ok: problems.length === 0, problems,
    forParent: human.filter((ac) => !isSigned(ac)).map((ac) => `${ac.id} ${ac.text}`),
    signed: human.filter(isSigned).map((ac) => `${ac.id} ${ac.text} (${ac.evidence.join('; ')})`),
  };
};
