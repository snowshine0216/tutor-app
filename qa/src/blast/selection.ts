import { VERIFY_STEPS } from '../steps';
import type { Classification } from './level';

export type PlannedStep = { name: typeof VERIFY_STEPS[number]['name']; command: string; omitted?: string };
type JourneySpec = { id: string; spec: string };
const browserCommand = (recipes: readonly JourneySpec[]) =>
  'npm run -s verify:e2e -w @tutor/qa -- ' + recipes.map(r => `'${r.spec.replace('qa/', '').replace(/\./g, '\\.')}$'`).join(' ');

export const planVerification = <T extends JourneySpec, B extends Classification>(blast: B, all: readonly T[], mutations: readonly string[]) => {
  const review = blast.level !== 'Small';
  const recipes = review ? all : all.filter(r => blast.journeys.includes(r.id));
  const steps = VERIFY_STEPS.map((s): PlannedStep => {
    if (s.name === 'e2e' && !review && !recipes.length) return { ...s, omitted: 'No page journeys selected' };
    if (s.name === 'e2e' && !review) return { ...s, command: browserCommand(recipes) };
    if (s.name !== 'mutate' || blast.level === 'Large') return { ...s };
    if (!mutations.length || !review) return { ...s, omitted: review ? 'No mutation set touched' : 'Not needed for Small' };
    return { ...s, command: 'npm run -s mutate:selected -- ' + mutations.join(' ') };
  });
  return { ...blast, recipes, steps, review, mutations };
};
