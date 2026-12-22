// Shared builders for the bridge tests: one clean native run and the helpers that vary it.
import { buildCheckEnvelopes, validateRunEvidence as validateRaw, type CheckClass, type EvidenceInput, type Obligation, type TutorRunInput, type TutorTestRow } from './check-evidence';
import { VERIFY_STEPS } from './steps';

export const SHA = '26287e628a8b9004fee9a9e349a641de2903cd45';
export const OTHER_SHA = '1111111111111111111111111111111111111111';

export const fullSteps = (): { name: string; status: string }[] => VERIFY_STEPS.map((s) => ({ name: s.name, status: 'pass' }));

const TESTS: TutorTestRow[] = [
  { file: 'backend/src/brain/parse.test.ts', name: 'parseGrade accepts a good reply', status: 'passed' },
  { file: 'shared/src/phase2-properties.test.ts', name: 'B15 seeded calculator overrides incorrect model verdicts', status: 'passed' },
  { file: 'backend/src/voice/relay-model.test.ts', name: 'B18 all 137257 bounded voice traces pass', status: 'passed' },
  { file: 'backend/src/voice/incident-path.test.ts', name: 'executes every registered voice fixture', status: 'passed' },
];

export const validRun = (): TutorRunInput => ({
  task: 'T200', runId: 'run-1', commit: SHA,
  report: {
    sha: SHA, dirty: false, ok: true, steps: fullSteps(),
    journeys: [{ title: 'J18 talk stall: recovers cleanly', status: 'passed', steps: [{ name: '1 photo-chat', path: 'e2e/1.png' }] }],
  },
  tests: TESTS,
  corrections: { rows: 10, problems: [] },
  checks: [{ id: 'C5', status: 'passed' }],
});

export const NATIVE = (): EvidenceInput['native'] => ({ ok: true, steps: fullSteps(), correctionsPresent: true, checks: validRun().checks, journeys: [], tests: [] });

type Base = Pick<EvidenceInput, 'candidateSha' | 'runSha' | 'dirty' | 'requiredClasses' | 'envelopes'>;
// Defaults every native-evidence field so each test states only what it varies.
export const validateRunEvidence = (i: Base & Partial<EvidenceInput>) =>
  validateRaw({ native: NATIVE(), receiptProblems: [], uncommitted: [], demands: [], ...i });

export const ob = (id: string, cls: string, capability: string, assertions: string[]): Obligation =>
  ({ id, rule: 'behavior.proof', class: cls, capability, assertions });

export const WITNESSES: Obligation[] = [
  ob('p', 'property', 'shared.verify', ['B15 seeded calculator overrides incorrect model verdicts']),
  ob('m', 'model', 'voice.relay', ['B18 all 137257 bounded voice traces pass']),
  ob('r', 'replay', 'voice.relay', ['executes every registered voice fixture']),
  ob('i', 'integration', 'brain.parse', ['parseGrade accepts a good reply']),
];

export const DEMANDS = [
  { capability: 'shared.verify', cls: 'property' as const, dirs: ['shared/src'] },
  { capability: 'voice.relay', cls: 'model' as const, dirs: ['backend/src/voice'] },
  { capability: 'voice.relay', cls: 'replay' as const, dirs: ['backend/src/voice'] },
  { capability: 'brain.parse', cls: 'integration' as const, dirs: ['backend/src/brain'] },
];

export const clean = (required: readonly CheckClass[], extra: Partial<EvidenceInput> = {}, run = validRun(), obligations: Obligation[] = WITNESSES) =>
  validateRunEvidence({
    candidateSha: SHA, runSha: SHA, dirty: false, requiredClasses: required,
    envelopes: buildCheckEnvelopes(run, required, obligations), obligations, demands: DEMANDS, ...extra,
  });
