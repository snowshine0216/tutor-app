// Gate limits for the written-explanation eval (T148, docs/SPEC-explain-eval.md §4).
import type { CheckedExplainCase } from './types';

export const MAX_PICK_DIFF = 2;

export const explainExitProblems = (cases: readonly CheckedExplainCase[]): string[] => {
  const pickDiffs = cases.filter((c) => !c.checks['note-pick'].ok);
  const hardFails = cases.flatMap((c) =>
    (['calc-or-empty', 'learned-claim', 'hint-leak'] as const)
      .filter((name) => !c.checks[name].ok)
      .map((name) => `${c.item.id} [${name}]: ${c.checks[name].detail ?? 'failed'}`));
  return [
    ...(pickDiffs.length > MAX_PICK_DIFF
      ? [`note-pick: ${pickDiffs.length} of ${cases.length} differ (at most ${MAX_PICK_DIFF}): ${pickDiffs.map((c) => c.item.id).join(', ')}`]
      : []),
    ...hardFails,
  ];
};
