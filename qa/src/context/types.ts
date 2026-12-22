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
export type Correction = { id: string; line: string };

export type World = {
  files: Readonly<Record<string, string>>;
  subFeatures: Readonly<Record<string, SubFeature>>;
  corrections: readonly Correction[];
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
