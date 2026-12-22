// Shapes shared by the context resolver, its declarations and its renderers.
export type Status = 'current' | 'proposed';

export type CheckDecl = {
  id: string; status: Status; summary: string; counterexample: string;
  plan: string; paths: readonly string[];
};

export type Binding = {
  paths: readonly string[]; subFeatures: readonly string[]; checks: readonly string[];
  corrections: readonly string[]; criteria: readonly { spec: string; ref: string }[]; controls: readonly string[];
};

export type SubFeature = { id: string; journey: string; guide: string; spec: string; line: string };
/** One declared guard: correction `id` (R111), its `key` (R111.1) and where the guarded test or check is. */
export type Correction = { id: string; key: string; file: string; line: number };

export type World = {
  files: Readonly<Record<string, string>>;
  subFeatures: Readonly<Record<string, SubFeature>>;
  /** The guards declared in any of `paths`, or of any of `ids`; only the files that can hold them are parsed. */
  correctionsFor: (paths: ReadonlySet<string>, ids: ReadonlySet<string>) => readonly Correction[];
  declarationProblems: readonly string[];
};

export type Input = { targets: readonly string[]; hints?: readonly string[] };

export type Control = { path: string; kind: 'unit' | 'journey'; why: string };
export type Cited = { id: string; guide: string; journey: string; source: string };

export type TargetContext = {
  path: string; status: 'declared' | 'inherited' | 'unmapped';
  subFeatures: Cited[]; checks: CheckDecl[]; callers: string[];
  corrections: { id: string; cite: string }[]; criteria: { spec: string; ref: string }[];
  controls: Control[]; commands: string[]; gaps: string[];
};

export type Candidate = { id: string; guide: string; line: string };
export type Brief = { targets: TargetContext[]; candidates: Candidate[]; gaps: string[]; fullSuite: boolean };
