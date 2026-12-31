import { expect, it } from 'vitest';
import { planVerification } from './selection';
import { parseBlastArgs } from './args';
import { ALL_LOCAL_MUTATION_SETS, isAllMutationSets, localMutateCommands, parcel, selectedLocalMutations, selectedMutations } from './mutations';

const recipes = [
  { id: 'J1', spec: 'qa/e2e/journeys/j1-read.spec.ts' },
  { id: 'J2', spec: 'qa/e2e/journeys/j2-talk.spec.ts' },
];
const steps = (level: 'Small' | 'Medium' | 'Large', journeys: string[] = [], mutations: string[] = []) =>
  planVerification({ level, reasons: [], journeys }, recipes, mutations);
const active = (plan: ReturnType<typeof steps>) => plan.steps.filter(step => !step.omitted).map(step => step.name);

it('always runs the common checks and limits the browser and mutation work by level', { meta: { guards: ['R362.9'] } }, () => {
  const common = ['checks', 'typecheck', 'test', 'offline', 'build'];
  expect(active(steps('Small'))).toEqual(common);
  expect(active(steps('Small', ['J1']))).toEqual([...common, 'e2e']);
  expect(steps('Small', ['J1']).recipes).toEqual([recipes[0]]);
  expect(active(steps('Medium'))).toEqual([...common, 'e2e']);
  expect(steps('Medium', [], ['shared']).steps.find(s => s.name === 'mutate')?.command).toContain('shared');
  expect(steps('Large', [], ['shared']).steps.find(s => s.name === 'mutate')?.command).toBe('npm run -s mutate:selected -- shared');
  expect(steps('Large').recipes).toEqual(recipes);
  expect([steps('Small').review, steps('Medium').review, steps('Large').review]).toEqual([false, true, true]);
});

it('allows only the full override', { meta: { guards: ['R362.10'] } }, () => {
  expect(parseBlastArgs([])).toBe(false);
  expect(parseBlastArgs(['--full'])).toBe(true);
  for (const args of [['--small'], ['--level', 'small'], ['--full', '--full'], ['--']]) {
    expect(() => parseBlastArgs(args)).toThrow();
  }
});

it('passes an anchored selected journey file to Playwright and uses the full command for Medium', { meta: { guards: ['R362.26'] } }, () => {
  const small = steps('Small', ['J1']).steps.find(step => step.name === 'e2e');
  const medium = steps('Medium', ['J1']).steps.find(step => step.name === 'e2e');
  expect(small?.command).toBe("npm run -s verify:e2e -w @tutor/qa -- 'e2e/journeys/j1-read\\.spec\\.ts$'");
  expect(medium?.command).toBe('npm run -s verify:e2e -w @tutor/qa');
});

it('includes mutation sets for tests across the recognized test filename extensions', { meta: { guards: ['R362.61'] } }, () => {
  const backend = selectedMutations('Medium', ['backend/src/brain/reviewer-parse.test.js']);
  expect.soft(backend).toEqual(['backend']);
  expect.soft(parcel('rest', backend)).toEqual(['backend']);
  expect(selectedMutations('Medium', ['shared/src/verify.test.mts'])).toEqual(['shared']);
});

it('refuses non-reading set names, ignores non-test stems, checks isAllMutationSets and sorts grouped files', { meta: { guards: ['R422.10'] } }, () => {
  for (const name of ['shared', 'backend', 'qa-1', 'qa-2', 'qa-3', 'qa-4']) {
    expect(() => localMutateCommands([name]), name).toThrow(/Unlisted mutation target/);
  }
  expect(() => localMutateCommands([])).toThrow(/No mutation target given/);
  expect(localMutateCommands(['qa/src/paths.ts', 'qa/src/evidence.ts'])).toEqual([
    { cmd: 'node_modules/.bin/stryker', args: ['run', 'qa/stryker.config.json', '--mutate', 'qa/src/evidence.ts,qa/src/paths.ts'] },
  ]);
  expect(selectedLocalMutations('Medium', ['shared/src/verify'], { full: false })).toEqual([]);
  expect(selectedLocalMutations('Medium', [], { full: false })).toEqual([]);
  expect(isAllMutationSets(ALL_LOCAL_MUTATION_SETS)).toBe(true);
  expect(isAllMutationSets([...ALL_LOCAL_MUTATION_SETS, 'extra'])).toBe(false);
  expect(isAllMutationSets(ALL_LOCAL_MUTATION_SETS.slice(0, -1))).toBe(false);
  const wrongLast = ALL_LOCAL_MUTATION_SETS.map((n, i) => (i === ALL_LOCAL_MUTATION_SETS.length - 1 ? 'wrong' : n));
  expect(isAllMutationSets(wrongLast)).toBe(false);
});

it('distinguishes Small, empty Medium, empty-path Large and multi-target local mutate commands', { meta: { guards: ['R422.11'] } }, () => {
  expect(steps('Small', [], ['qa/src/evidence.ts']).steps.find(s => s.name === 'mutate')?.omitted).toBe('Not needed for Small');
  expect(steps('Medium', [], []).steps.find(s => s.name === 'mutate')?.omitted).toBe('No mutated file touched');
  const large = steps('Large', [], []).steps.find(s => s.name === 'mutate');
  expect([large?.omitted, large?.command]).toEqual([undefined, 'npm run -s mutate']);
  const multi = steps('Medium', [], ['reading', 'qa/src/evidence.ts']).steps.find(s => s.name === 'mutate');
  expect(multi?.command).toBe('npm run -s mutate:selected -- reading qa/src/evidence.ts');
});
