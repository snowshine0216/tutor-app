import { expect, it } from 'vitest';
import { ALL_LOCAL_MUTATION_SETS, selectedLocalMutations, selectedMutations } from './mutations';

// Fixed snapshot of the last 25 first-parent merges on origin/main (from ccc50cdb back to 85aaaee6).
// Runs offline without needing Git history.
type MergeSample = {
  sha: string;
  pr: string;
  level: 'Small' | 'Medium' | 'Large';
  changedFiles: number;
  strykerFiles: string[];
  reading: boolean;
  configTouched?: boolean;
};

const LAST_25_MERGES: readonly MergeSample[] = [
  { sha: 'ccc50cdb', pr: '#76', level: 'Large', changedFiles: 43, strykerFiles: [], reading: true },
  { sha: '7e63e706', pr: '#75', level: 'Large', changedFiles: 28, strykerFiles: [], reading: true },
  { sha: '9339a51a', pr: '#74', level: 'Large', changedFiles: 42, strykerFiles: [], reading: false },
  { sha: 'd3a9b0a3', pr: '#73', level: 'Medium', changedFiles: 3, strykerFiles: [], reading: false },
  { sha: 'f31f6ac5', pr: '#72', level: 'Large', changedFiles: 396, strykerFiles: ['qa/src/evidence.ts'], reading: true },
  { sha: '95bfeabd', pr: '#71', level: 'Large', changedFiles: 87, strykerFiles: [], reading: true },
  { sha: '53c8cf63', pr: '#70', level: 'Large', changedFiles: 27, strykerFiles: [], reading: false },
  { sha: 'd063d385', pr: '#69', level: 'Large', changedFiles: 6, strykerFiles: [], reading: false },
  { sha: '97b752f8', pr: '#68', level: 'Large', changedFiles: 174, strykerFiles: [], reading: true },
  { sha: '745043e1', pr: '#67', level: 'Large', changedFiles: 43, strykerFiles: [], reading: false },
  { sha: '59159518', pr: '#66', level: 'Large', changedFiles: 122, strykerFiles: [], reading: true },
  { sha: '800d5c3a', pr: '#65', level: 'Large', changedFiles: 23, strykerFiles: [], reading: false },
  { sha: 'bf1af3ce', pr: '#64', level: 'Large', changedFiles: 114, strykerFiles: ['shared/src/choice.ts', 'shared/src/match.ts', 'shared/src/verify.ts'], reading: true },
  { sha: '13aadf91', pr: '#63', level: 'Large', changedFiles: 35, strykerFiles: [], reading: false },
  { sha: '3d4a69e2', pr: '#62', level: 'Large', changedFiles: 145, strykerFiles: [], reading: false },
  { sha: '11f35631', pr: '#61', level: 'Large', changedFiles: 234, strykerFiles: [], reading: false },
  { sha: '90b0b3bf', pr: '#60', level: 'Large', changedFiles: 105, strykerFiles: ['shared/src/verify.ts'], reading: true },
  { sha: '19ec665d', pr: '#59', level: 'Large', changedFiles: 47, strykerFiles: [], reading: true },
  { sha: '01c927c4', pr: '#58', level: 'Large', changedFiles: 18, strykerFiles: [], reading: false },
  { sha: 'f10958c7', pr: '#53', level: 'Large', changedFiles: 146, strykerFiles: [], reading: true },
  { sha: 'b91230be', pr: '#57', level: 'Large', changedFiles: 58, strykerFiles: [], reading: true },
  { sha: '6b4256df', pr: '#56', level: 'Large', changedFiles: 37, strykerFiles: [], reading: false },
  { sha: '800399c8', pr: '#55', level: 'Large', changedFiles: 63, strykerFiles: [], reading: true },
  {
    sha: '4c1a1cd0', pr: '#54', level: 'Large', changedFiles: 95, reading: false, configTouched: true,
    strykerFiles: [
      'qa/src/blast/imports.ts', 'qa/src/blast/level.ts', 'qa/src/blast/mutations.ts', 'qa/src/blast/night.ts',
      'qa/src/blast/policy.ts', 'qa/src/blast/reach.ts', 'qa/src/blast/report-proof.ts', 'qa/src/blast/routes.ts',
      'qa/src/blast/selection.ts', 'qa/src/blast/tests.ts', 'qa/src/evidence-report.ts', 'qa/src/evidence.ts',
      'qa/src/publication.ts',
    ],
  },
  { sha: '85aaaee6', pr: '#51', level: 'Large', changedFiles: 11, strykerFiles: [], reading: false },
];

const pathsOf = (m: MergeSample) => [
  ...m.strykerFiles,
  ...(m.reading ? ['web/src/api.ts'] : []),
  ...(m.configTouched ? ['qa/stryker.config.json', 'qa/src/mutation-parts.ts'] : []),
  ...(m.level === 'Large' ? ['deploy/start.sh'] : ['docs/note.md']),
];

it('replays the last 25 origin/main merges comparing old set selection and new local file selection', { meta: { guards: ['R422.9'] } }, () => {
  expect(LAST_25_MERGES).toHaveLength(25);
  const noStryker = LAST_25_MERGES.filter(m => m.strykerFiles.length === 0);
  const noLocalAtAll = LAST_25_MERGES.filter(m => m.strykerFiles.length === 0 && !m.reading);
  expect(noStryker).toHaveLength(21);
  expect(noLocalAtAll).toHaveLength(12);
  for (const m of LAST_25_MERGES) {
    const paths = pathsOf(m);
    const oldSel = selectedMutations(m.level, paths);
    const newSel = selectedLocalMutations(m.level, paths, { full: false });
    expect(oldSel, m.pr).toEqual(m.level === 'Large' ? ALL_LOCAL_MUTATION_SETS : []);
    expect(newSel, m.pr).toEqual([...(m.reading ? ['reading'] : []), ...m.strykerFiles]);
  }
});
