import { replayInputs } from './proof-coverage';

export const exampleJourney = {
  title: 'J1 example', steps: [{ name: '1 screen', path: 'screen.png' }], status: 'passed',
};
export const exampleProof = (sha: string) => {
  const replay = { sha, set: 'synthetic', mode: 'replay', spentCny: 0, dirty: false };
  const identity = { model: 'example', effort: 'low' };
  const practice = { ...identity, id: 'sample', kind: 'practice' };
  const grade = { ...identity, case: 'first', repeat: 1 };
  const failures = { reading: [], talk: [], math: [], worksheet: [], explanation: [] };
  return new Map(Object.entries({
    [replayInputs.grading]: [grade],
    [replayInputs.practice]: [practice],
    [replayInputs.worksheets]: [{ ...identity, case: 'test' }],
    'tasks/acceptance.yaml': { T999: ['C1:unit'] },
    'qa/feature-map.yaml': { journeys: [{ id: 'J1', cases: ['J1 example'], caseSteps: { 'J1 example': ['1 screen'] }, steps: ['1 screen'] }] },
    'docs/qa/corrections.md': '| R1 | 2026-12-17 | example | test | test: qa/src/example.test.ts :: detects defect |\n',
    'qa/correction-cases.json': [{ id: 'R1', ref: 'test: qa/src/example.test.ts :: detects defect', names: ['detects defect'] }],
    '@run/corrections.json': { rows: 1, groups: 1, members: 1, problems: [] },
    '@run/grading.json': { ...replay, suite: 'grading', runs: [{ ...grade, ok: true, items: [{}] }] },
    '@run/practice.json': { ...replay, suite: 'practice', runs: [{ ...practice, findings: [] }] },
    '@run/worksheets.json': { ...replay, suite: 'worksheets', runs: [{ ...identity, id: 'test', findings: [] }] }, '@run/retrieval.json': { ...replay, suite: 'retrieval', mode: 'scripted', passed: true },
    '@run/reading.json': { ...replay, suite: 'reading', mode: 'scripted', passed: true, failures, figure: { figureGrading: [], figureSameStem: [], figureOldRecording: [], figureReading: [], figureTextMerged: [] } },
  }).map(([name, value]) => [name, Buffer.from(typeof value === 'string' ? value : JSON.stringify(value))]));
};
