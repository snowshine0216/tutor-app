import type { Gates } from './compare';

// The parent's thresholds for compare (S4: committed only with QA_APPROVED_GATE_CHANGE=1). Revisit accuracyDrop with the noise measured in T52.
export const GATES: Gates = { accuracyDrop: 0.03, silentMisreadRise: 0, guessedSkipped: 0, confirmRateRise: 0.1 };
