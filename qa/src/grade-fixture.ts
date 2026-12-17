// Minimal synthetic dossier shared by the two grade test boundaries.
export const exampleJourney = {
  title: 'J1 example', steps: [{ name: '1 screen', path: 'screen.png' }], status: 'passed',
};
export const exampleProof = (sha: string) => {
  const replay = { sha, set: 'synthetic', mode: 'replay', spentCny: 0, dirty: false, runs: [{}] };
  return new Map(Object.entries({
    'qa/feature-map.yaml': { journeys: [{ id: 'J1', cases: ['J1 example'], steps: ['1 screen'] }] },
    '@run/corrections.json': { rows: 1, groups: 1, members: 1, problems: [] },
    '@run/grading.json': { ...replay, suite: 'grading' },
    '@run/practice.json': { ...replay, suite: 'practice' },
    '@run/worksheets.json': { ...replay, suite: 'worksheets' },
    '@run/reading.json': { ...replay, suite: 'reading', mode: 'scripted', passed: true },
  }).map(([name, value]) => [name, Buffer.from(JSON.stringify(value))]));
};
