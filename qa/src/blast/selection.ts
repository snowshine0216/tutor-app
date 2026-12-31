import { VERIFY_STEPS } from '../steps';
import type { Classification } from './level';
import { isAllMutationSets } from './mutations';

export type PlannedStep = { name: typeof VERIFY_STEPS[number]['name']; command: string; omitted?: string };
type JourneySpec = { id: string; spec: string };
type BlastLike = Classification & { paths?: readonly string[]; full?: boolean };
const OMIT_MEDIUM = 'No mutated file touched';
const OMIT_LARGE = 'No mutated file touched; GitHub runs every mutation set before the merge';
const browserCommand = (recipes: readonly JourneySpec[]) =>
  'npm run -s verify:e2e -w @tutor/qa -- ' + recipes.map(r => `'${r.spec.replace('qa/', '').replace(/\./g, '\\.')}$'`).join(' ');

const isFullMutate = (blast: BlastLike, mutations: readonly string[]) =>
  !!blast.full || isAllMutationSets(mutations) || (blast.level === 'Large' && !mutations.length && !blast.paths?.length);

const mutateStep = (step: typeof VERIFY_STEPS[number], blast: BlastLike, mutations: readonly string[], review: boolean): PlannedStep => {
  if (!review) return { ...step, omitted: 'Not needed for Small' };
  if (isFullMutate(blast, mutations)) return { ...step };
  if (!mutations.length) return { ...step, omitted: blast.level === 'Large' ? OMIT_LARGE : OMIT_MEDIUM };
  return { ...step, command: 'npm run -s mutate:selected -- ' + mutations.join(' ') };
};

export const planVerification = <T extends JourneySpec, B extends BlastLike>(blast: B, all: readonly T[], mutations: readonly string[]) => {
  const review = blast.level !== 'Small';
  const recipes = review ? all : all.filter(r => blast.journeys.includes(r.id));
  const steps = VERIFY_STEPS.map((s): PlannedStep => {
    if (s.name === 'e2e' && !review && !recipes.length) return { ...s, omitted: 'No page journeys selected' };
    if (s.name === 'e2e' && !review) return { ...s, command: browserCommand(recipes) };
    if (s.name === 'mutate') return mutateStep(s, blast, mutations, review);
    return { ...s };
  });
  return { ...blast, recipes, steps, review, mutations };
};
