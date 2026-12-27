import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { classifyGit } from './git';
import { byPath } from './git-diff';
import { selectedMutations } from './mutations';
import { FEATURE_MAP, readRecipes } from './recipes';
import { planVerification } from './selection';

export const ciBase = () => {
  const base = process.env.TUTOR_BASE_SHA ?? '';
  if (!/^[a-f0-9]{40}$/.test(base)) throw new Error('missing trusted PR base SHA');
  return base;
};

export const verificationInput = (root: string, options: Parameters<typeof classifyGit>[1] = {}) => {
  const blast = classifyGit(root, options);
  const map = options.working ? readFileSync(join(root, FEATURE_MAP), 'utf8')
    : byPath(root, blast.candidate, p => p === FEATURE_MAP)[FEATURE_MAP];
  const recipes = readRecipes(map ?? '');
  return { blast, recipes, mutations: selectedMutations(blast.level, blast.paths) };
};

export type VerificationInput = ReturnType<typeof verificationInput>;
export const verificationPlan = (input: VerificationInput) => {
  const plan = planVerification(input.blast, input.recipes, input.mutations);
  const selected = new Set(plan.recipes.map(recipe => recipe.id));
  return { ...plan, selection: {
    journeys: [...selected], omittedJourneys: input.recipes.map(recipe => recipe.id).filter(id => !selected.has(id)),
    mutations: [...plan.mutations], omittedMutations: selectedMutations('Large', []).filter(id => !plan.mutations.includes(id)),
    review: plan.review,
  } };
};
