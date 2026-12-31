import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parentReviewedFromGit } from '../parent-review';
import { classifyGit, type GitBlast } from './git';
import { byPath } from './git-diff';
import { ALL_LOCAL_MUTATION_SETS, selectedLocalMutations, selectedMutations } from './mutations';
import { FEATURE_MAP, readRecipes } from './recipes';
import { planVerification } from './selection';

export const ciBase = () => {
  const base = process.env.TUTOR_BASE_SHA ?? '';
  if (!/^[a-f0-9]{40}$/.test(base)) throw new Error('missing trusted PR base SHA');
  return base;
};

export const applyParentReviewFloor = (root: string, blast: GitBlast, options: Parameters<typeof classifyGit>[1] = {}): GitBlast => {
  if (blast.level !== 'Small') return blast;
  try {
    const paths = parentReviewedFromGit(root, options.base, options.candidate, options.working);
    if (!paths.length) return blast;
    return { ...blast, level: 'Large', reasons: [...blast.reasons, `parent-reviewed paths require Large: ${paths.join(', ')}`] };
  } catch (error) {
    const reason = error instanceof Error ? error.message.trim().split('\n').at(-1) : String(error);
    return { ...blast, level: 'Large', full: true, reasons: [...blast.reasons, `cannot check parent-reviewed paths: ${reason}`] };
  }
};

export const verificationInput = (root: string, options: Parameters<typeof classifyGit>[1] = {}) => {
  const blast = applyParentReviewFloor(root, classifyGit(root, options), options);
  const map = options.working ? readFileSync(join(root, FEATURE_MAP), 'utf8')
    : byPath(root, blast.candidate, p => p === FEATURE_MAP)[FEATURE_MAP];
  const recipes = readRecipes(map ?? '');
  const mutations = selectedLocalMutations(blast.level, blast.paths, { full: !!blast.full, deletedPaths: blast.deletedPaths });
  return { blast, recipes, mutations };
};

export type VerificationInput = ReturnType<typeof verificationInput>;
export const verificationPlan = (input: VerificationInput) => {
  const plan = planVerification(input.blast, input.recipes, input.mutations);
  const selected = new Set(plan.recipes.map(recipe => recipe.id));
  const hostedMutations = selectedMutations(input.blast.level, input.blast.paths);
  return { ...plan, selection: {
    journeys: [...selected], omittedJourneys: input.recipes.map(recipe => recipe.id).filter(id => !selected.has(id)),
    mutations: [...plan.mutations], omittedMutations: ALL_LOCAL_MUTATION_SETS.filter(id => !plan.mutations.includes(id)),
    hostedMutations, review: plan.review,
  } };
};
