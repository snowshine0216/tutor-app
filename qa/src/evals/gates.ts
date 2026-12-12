import type { Gates } from './compare';

// The parent's thresholds for compare (S4: committed only with QA_APPROVED_GATE_CHANGE=1).
// T52 (parent 2026-12-11), revised after the P3 review (parent 2026-12-12): a live run widens accuracyDrop,
// silentMisreadRise and silentWrongMarkRise by the baseline's noise band ÷ √repeats; a replay is never widened; a
// cut-off guess stays absolute; the real set (7 photos, 10–15 points of noise across repeats) is report-only.
// T52d: silent wrong marks (a right answer shown ✗ without asking) and failed calls may not rise.
export const GATES: Gates = {
  accuracyDrop: 0.03, silentMisreadRise: 0, guessedSkipped: 0, confirmRateRise: 0.1, reportOnlySets: ['real'],
  silentWrongMarkRise: 0, failedRise: 0,
};
