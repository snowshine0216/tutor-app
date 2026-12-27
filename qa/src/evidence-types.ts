import type { VerificationProof } from './blast/report-proof';
import type { Journey } from './journeys';

export type Kind = 'unit' | 'api' | 'ui' | 'eval' | 'review' | 'human';
export type Ac = { id: string; text: string; kind: Kind; evidence: readonly string[] };
export type EvidenceFile = { task: string; since?: string; acs: readonly Ac[] };
export type RunReport = { sha: string; dirty: boolean; ok: boolean; journeys?: readonly Journey[] };
export type TestRow = { file: string; name: string; status: string; guards?: readonly string[] };
export type DiffLine = { path: string; text: string };
export type JudgeInput = {
  accepted: readonly string[];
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
  verification?: VerificationProof;
  read: (path: string) => string | undefined;
};
/** forParent: human ACs still waiting; signed: human ACs the parent signed off ("parent: <date> <what they saw>"). */
export type Verdict = { ok: boolean; problems: string[]; forParent: string[]; signed: string[] };
