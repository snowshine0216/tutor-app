// Pure: deep classes are proven only by named witnesses the plan cites for the capability that demands them.
import { dirname, posix } from 'node:path';
import type { CheckClass, TutorTestRow } from './check-envelope';
import type { Obligation } from './check-obligations';

export const DEEP_CLASSES: readonly CheckClass[] = ['property', 'fuzz', 'model', 'replay', 'integration'];
export const FILE_BINDING_LIMITATION =
  'deep witnesses are bound by full test name and test directory only: adapter-v1 cannot name the witness test file';

export type Demand = { capability: string; cls: CheckClass; dirs: string[] };
type Cap = { id: string; paths: string[]; boundaries?: string[]; checks?: string[]; model?: unknown };
export type AdapterView = { capabilities: Cap[] };
type PlanView = { changedCapabilities: string[]; impactedCapabilities: string[]; obligations: readonly Obligation[] };

export const isDeep = (cls: CheckClass): boolean => DEEP_CLASSES.includes(cls);

export const witnessNames = (obligations: readonly Obligation[], cls: CheckClass): string[] =>
  obligations.filter((o) => o.class === cls).flatMap((o) => o.assertions ?? []);

const dirOf = (path: string): string => {
  const base = path.split('*')[0]!;
  return base.endsWith('/') ? base.slice(0, -1) : dirname(base);
};

// Mirrors the pinned planner: a changed capability owes its boundary classes, any capability owes its declared checks and model.
const classesFor = (cap: Cap, changed: boolean, plan: PlanView, boundaryClasses: Record<string, string[]>): CheckClass[] => {
  const raw = [
    ...(changed ? (cap.boundaries ?? []).flatMap((b) => boundaryClasses[b] ?? []) : []),
    ...(cap.checks ?? []), ...(cap.model ? ['model'] : []),
    ...plan.obligations.filter((o) => o.capability === cap.id).map((o) => o.class ?? ''),
  ];
  return [...new Set(raw)].filter((c): c is CheckClass => isDeep(c as CheckClass));
};

export const deepDemands = (adapter: AdapterView, plan: PlanView, boundaryClasses: Record<string, string[]>): Demand[] =>
  adapter.capabilities
    .filter((c) => [...plan.changedCapabilities, ...plan.impactedCapabilities].includes(c.id))
    .flatMap((cap) => classesFor(cap, plan.changedCapabilities.includes(cap.id), plan, boundaryClasses)
      .map((cls) => ({ capability: cap.id, cls, dirs: [...new Set(cap.paths.map(dirOf))] })));

export const witnessMessage = (cls: CheckClass, capability: string): string => `no named ${cls} witness for ${capability}`;

const hasWitness = (obligations: readonly Obligation[], d: Demand): boolean =>
  obligations.some((o) => o.class === d.cls && o.capability === d.capability && (o.assertions?.length ?? 0) > 0);

export type DeepGaps = { messages: string[]; classes: CheckClass[] };

export const deepGaps = (required: readonly CheckClass[], demands: readonly Demand[], obligations: readonly Obligation[]): DeepGaps => {
  const mine = demands.filter((d) => required.includes(d.cls));
  const open = mine.filter((d) => !hasWitness(obligations, d));
  const unexplained = required.filter((c) => isDeep(c) && !mine.some((d) => d.cls === c));
  return {
    messages: [...open.map((d) => witnessMessage(d.cls, d.capability)), ...unexplained.map((c) => witnessMessage(c, '(unknown capability)'))],
    classes: [...new Set([...open.map((d) => d.cls), ...unexplained])],
  };
};

// Normalise first: `voice/../brain/x` is a brain file. Absolute or still-escaping paths never count as inside a folder.
const underDirs = (file: string, dirs: readonly string[]): boolean => {
  const path = posix.normalize(file);
  if (posix.isAbsolute(path) || path.split('/').includes('..')) return false;
  return dirs.some((d) => path.startsWith(`${posix.normalize(d)}/`));
};

export type WitnessIssue = { cls: CheckClass; message: string };

export const witnessFileProblems = (tests: readonly TutorTestRow[], demands: readonly Demand[], obligations: readonly Obligation[]): WitnessIssue[] =>
  demands.flatMap((d) => obligations
    .filter((o) => o.class === d.cls && o.capability === d.capability)
    .flatMap((o) => (o.assertions ?? []).flatMap((name) => tests
      .filter((t) => t.name === name && d.dirs.length > 0 && !underDirs(t.file, d.dirs))
      .map((t) => ({ cls: d.cls, message: `witness "${name}" for ${d.capability}/${d.cls} ran in ${t.file}, outside the capability test directories (${d.dirs.join(', ')})` })))));

const COUNT_FIELD: Partial<Record<CheckClass, string>> = { property: 'cases', fuzz: 'corpus' };

// The pinned runner needs a positive executed count for generated-input classes; native test rows report none, so never fabricate one.
export const countGaps = (required: readonly CheckClass[], unprovenClasses: readonly CheckClass[]): DeepGaps => {
  const open = required.filter((c) => COUNT_FIELD[c] && !unprovenClasses.includes(c));
  return {
    classes: open,
    messages: open.map((c) => `${c} witnesses report no executed ${COUNT_FIELD[c]} count (native test rows carry none); the pinned runner requires a positive count`),
  };
};
