import { repoRoot } from '../checks/repo-files';
import { parseBlastArgs } from './args';
import { classifyGit } from './git';
import { isAllMutationSets } from './mutations';
import { verificationInput, verificationPlan } from './plan';

const printMutations = (plan: ReturnType<typeof verificationPlan>) => {
  console.log('mutated locally:', plan.mutations.join(', ') || 'none');
  if (plan.level === 'Large' && !isAllMutationSets(plan.mutations)) {
    console.log('GitHub runs every mutation set before the merge:', plan.selection.hostedMutations.join(', '));
  } else if (plan.level === 'Medium' && plan.selection.hostedMutations.length) {
    console.log('hosted mutation sets:', plan.selection.hostedMutations.join(', '));
  }
};

const printPlan = (plan: ReturnType<typeof verificationPlan>) => {
  console.log(plan.level, ...plan.reasons.map(reason => '\n- ' + reason));
  for (const step of plan.steps) console.log(step.omitted ? `omit ${step.name} (${step.omitted})` : `run ${step.name} · ${step.command}`);
  console.log('journeys:', plan.recipes.map(recipe => recipe.id).join(', ') || 'none');
  printMutations(plan);
  console.log(plan.review ? 'Independent grade and acceptance evidence required' : 'Independent grade and acceptance evidence not needed');
};

const main = () => {
  const root = repoRoot();
  const options = { working: true, full: parseBlastArgs(process.argv.slice(2)) };
  try {
    printPlan(verificationPlan(verificationInput(root, options)));
  } catch (error) {
    const blast = classifyGit(root, options);
    console.error('Large · verification selection could not be established; every check is required');
    console.error(...blast.reasons, error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
};
main();
