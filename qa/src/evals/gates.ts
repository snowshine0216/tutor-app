import type { Gates } from './compare';

// The parent's thresholds for compare (S4: committed only with QA_APPROVED_GATE_CHANGE=1).
// T52 (parent 2026-12-11): each baseline's own noise band widens accuracyDrop and silentMisreadRise (compareRun);
// a cut-off guess stays absolute; the real set (7 photos, 10–15 points of noise across repeats) is report-only.
export const GATES: Gates = { accuracyDrop: 0.03, silentMisreadRise: 0, guessedSkipped: 0, confirmRateRise: 0.1, reportOnlySets: ['real'] };
