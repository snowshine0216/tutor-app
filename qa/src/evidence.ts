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
const NOT_BEHAVIOUR = (p: string) => p.startsWith('qa/evidence/') || p.startsWith('tasks/') || p.endsWith('.md') || MANIFEST.test(p);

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
// so a screenshot can be neither stale nor from a failed run, nor just any file that exists.
const journeyProblem = (ac: Ac, rest: string, report: RunReport | undefined): string | null => {
  const [id, step = ''] = rest.split('::').map((x) => x.trim());
  if (!step) return `${ac.id}: name the step (journey: <J-id> :: <step> or video)`;
  if (!report) return null;
  const j = (report.journeys ?? []).find((x) => x.title.startsWith(`${id} `));
  if (!j) return `${ac.id}: journey ${id} did not run in this verify run`;
  if (j.status !== 'passed') return `${ac.id}: journey ${id} did not pass in this verify run (${j.status})`;
  if (step === 'video') return j.video ? null : `${ac.id}: journey ${id} has no video in this verify run`;
  return j.steps.some((x) => x.name.includes(step)) ? null : `${ac.id}: journey ${id} has no step "${step}" in this verify run`;
};

const logProblem = (ac: Ac, path: string, i: JudgeInput): string | null => {
  const text = i.read(path);
  if (text === undefined) return `${ac.id}: log ${path} does not exist`;
  if (path.startsWith('@run/')) return null;
  const sha = text.match(/^commit:\s*([0-9a-f]{7,40})\s*$/m)?.[1];
  if (!sha) return `${ac.id}: log ${path} has no "commit: <sha>" line; capture it with npm run evidence:log`;
  if (/^dirty:\s*true\s*$/m.test(text)) return `${ac.id}: log ${path} was captured on a dirty tree`;
  const changed = i.changedSince(sha);
  if (!changed) return `${ac.id}: log ${path} names commit ${sha}, which is not in this branch`;
  const stale = changed.filter((p) => i.taskPaths.includes(p) && !NOT_BEHAVIOUR(p));
  return stale.length ? `${ac.id}: log ${path} is stale: ${stale.join(', ')} changed since ${sha}; capture it again` : null;
};

const refProblem = (ac: Ac, ref: string, i: JudgeInput): string | null => {
  const m = ref.match(/^(\w+):\s*(.+)$/);
  if (!m) return `${ac.id}: cannot read evidence "${ref}" (use <type>: <path>)`;
  const [, type, rest] = m;
  if (!PROVES[ac.kind].includes(type)) return `${ac.id}: "${type}" evidence cannot prove a ${ac.kind} AC (use ${PROVES[ac.kind].join(', ')})`;
  if (type === 'test') return testProblem(ac, rest, i.tests);
  if (type === 'log') return logProblem(ac, rest.trim(), i);
  if (type === 'journey') return journeyProblem(ac, rest, i.report);
  if (type === 'parent') return SIGN_OFF.test(rest) ? null : `${ac.id}: write a sign-off as "parent: YYYY-MM-DD <what the parent saw>"`;
  return i.read(rest.trim()) !== undefined ? null : `${ac.id}: ${type} ${rest.trim()} does not exist`;
};

// The agent writes the sign-off on the parent's word in the session; merge:safe never treats it as enough (merge.ts).
const SIGN_OFF = /^\s*\d{4}-\d{2}-\d{2}\s+\S/;

const acProblems = (ac: Ac, i: JudgeInput): string[] => {
  if (!Object.hasOwn(PROVES, ac.kind)) return [`${ac.id}: unknown kind "${ac.kind}" (use ${Object.keys(PROVES).join(', ')})`];
  if (ac.evidence.length === 0) return ac.kind === 'human' ? [] : [`${ac.id}: no evidence`];
  return ac.evidence.flatMap((ref) => { const p = refProblem(ac, ref, i); return p ? [p] : []; });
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

export const judge = (i: JudgeInput): Verdict => {
  const agentAcs = i.file.acs.filter((ac) => ac.kind !== 'human');
  const problems = [
    ...reportProblems(i), ...(agentAcs.length ? [] : [NO_AGENT_AC]), ...i.file.acs.flatMap((ac) => acProblems(ac, i)), ...pathRule(i), ...harnessRule(i),
  ];
  const human = i.file.acs.filter((ac) => ac.kind === 'human');
  return {
    ok: problems.length === 0, problems,
    forParent: human.filter((ac) => ac.evidence.length === 0).map((ac) => `${ac.id} ${ac.text}`),
    signed: human.filter((ac) => ac.evidence.length > 0).map((ac) => `${ac.id} ${ac.text} (${ac.evidence.join('; ')})`),
  };
};
