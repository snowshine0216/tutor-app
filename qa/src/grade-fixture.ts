import { explainInputs } from './explain-proof';
import { LONG_PAGE_CHECKS, longPageInputs } from './long-page-proof';
import { understandInputs } from './understand-proof';
import { replayInputs } from './proof-coverage';
import { CHECK_NAMES } from './evals/teach/types';
import { retrievalInputs } from './retrieval-proof';

export const pngFixture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX+cAAAAASUVORK5CYII=', 'base64');

export const exampleJourney = {
  title: 'J1 example', steps: [{ name: '1 screen', path: 'screen.png' }], status: 'passed',
};
// A string, so this declaration is a fixture and not one of the suite's guards.
const GUARDED = "it('detects defect', { meta: { guards: ['R1.1'] } }, () => { expect(1).toBe(1); });\n";
export const exampleSources = () => ({
  candidate: [{ path: 'qa/src/example.test.ts', text: GUARDED }], base: [{ path: 'qa/src/example.test.ts', text: GUARDED }],
});
const retrievalProof = (replay: object) => {
  const repeats = [1, 2, 3];
  return {
    [retrievalInputs.cases]: { notes: [{ id: 'n1', subject: 'math' }], cases: [{ id: 1, subject: 'math' }] },
    [retrievalInputs.replies]: repeats.map((repeat) => ({ set: 'made-up', repeat, case: 1, calls: [{ text: '{"items":[{"i":0,"notes":[1]}]}' }] })),
    '@run/retrieval.json': { ...replay, suite: 'retrieval', mode: 'scripted', passed: true, results: repeats.map((repeat) => ({
      set: 'made-up', repeat, gaps: [], fellBack: [], unrecorded: [], unasked: [], differs: [], rows: [{ case: 1, got: ['n1'] }],
    })) },
  };
};
const teachProof = (replay: object) => {
  const reader = Array.from({ length: 13 }, (_, i) => ({ reply: `reply ${i}`, right: true, counted: true }));
  const checks = Object.fromEntries(CHECK_NAMES.map((name) => [name, { status: 'pass' }]));
  return {
    [replayInputs.teach]: { talks: [{ id: 'talk' }], reader },
    '@run/teach.json': { ...replay, suite: 'teach', talks: [{ transcript: { id: 'talk', caseId: 'c', turns: [{ role: 'tutor' }] }, checks }], reader },
  };
};
const explainProof = (replay: object) => {
  const ok = { ok: true };
  const checks = { 'note-pick': ok, 'calc-or-empty': ok, 'learned-claim': ok, 'hint-leak': ok };
  return {
    [explainInputs.cases]: { sheets: [{ cases: [{ id: 'q1' }] }] },
    [explainInputs.replies]: { sheets: [] },
    [explainInputs.accepted]: { recording: '0'.repeat(64), by: 'parent', on: '2026-12-29', words: 'none', problems: [] },
    '@run/explain.json': { ...replay, suite: 'explain', cases: [{ item: { id: 'q1' }, checks }] },
  };
};
const understandProof = (replay: object) => {
  const names = ['key-words', 'held-meaning', 'no-answer', 'hard-first', 'one-question', 'end-meaning', 'no-fallback', 'turn-limit'];
  const checks = Object.fromEntries(names.map((name) => [name, { ok: true }]));
  return {
    [understandInputs.cases]: { sheets: [{ id: 'p1', cases: [{ id: 'u1' }] }] },
    '@run/understand.json': { ...replay, suite: 'understand', photo: [{ id: 'p1', found: 4 }], cases: [{ item: { id: 'u1' }, checks }], problems: [] },
  };
};
const longPageProof = (replay: object) => {
  const checks = Object.fromEntries(LONG_PAGE_CHECKS.map((name) => [name, { ok: true }]));
  return {
    [longPageInputs.cases]: { sheets: [{ id: 'math-24' }, { id: 'english-18' }] },
    '@run/long-page.json': { ...replay, suite: 'long-page', pages: [{ id: 'math-24', checks }, { id: 'english-18', checks }], problems: [] },
  };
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
    'qa/feature-map.yaml': { journeys: [{ id: 'J1', spec: 'qa/e2e/journeys/j1-read.spec.ts', routes: ['/read'], cases: ['J1 example'], caseSteps: { 'J1 example': ['1 screen'] }, steps: ['1 screen'] }] },
    'qa/src/example.test.ts': GUARDED,
    '@run/corrections.json': { rows: 1, groups: 1, members: 1, problems: [], outcomes: [{ key: 'R1.1', status: 'passed', problems: [] }] },
    '@run/checks.json': [{ id: 'C5', status: 'passed' }],
    '@run/grading.json': { ...replay, suite: 'grading', runs: [{ ...grade, ok: true, items: [{}] }] },
    '@run/practice.json': { ...replay, suite: 'practice', runs: [{ ...practice, findings: [] }] },
    '@run/worksheets.json': { ...replay, suite: 'worksheets', runs: [{ ...identity, id: 'test', findings: [] }] }, ...retrievalProof(replay), ...teachProof(replay), ...explainProof(replay), ...understandProof(replay), ...longPageProof(replay),
    '@run/reading.json': { ...replay, suite: 'reading', mode: 'scripted', passed: true, failures, figure: { figureGrading: [], figureSameStem: [], figureOldRecording: [], figureReading: [], figureTextMerged: [] } },
  }).map(([name, value]) => [name, Buffer.from(typeof value === 'string' ? value : JSON.stringify(value))])).set('@run/screen.png', pngFixture);
};
