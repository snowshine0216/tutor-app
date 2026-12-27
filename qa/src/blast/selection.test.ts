import { expect, it } from 'vitest';
import { planVerification } from './selection';
import { parseBlastArgs } from './args';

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
  expect(steps('Large', [], ['shared']).steps.find(s => s.name === 'mutate')?.command).toBe('npm run -s mutate');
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
