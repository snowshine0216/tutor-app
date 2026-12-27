import { repoRoot } from '../checks/repo-files';
import { parseBlastArgs } from './args';
import { classifyGit } from './git';
import { verificationInput, verificationPlan } from './plan';

const main = () => {
  const root = repoRoot();
  const options = { working: true, full: parseBlastArgs(process.argv.slice(2)) };
  try {
    const plan = verificationPlan(verificationInput(root, options));
    console.log(plan.level, ...plan.reasons.map(reason => '\n- ' + reason));
    for (const step of plan.steps) console.log(step.omitted ? `omit ${step.name} (${step.omitted})` : `run ${step.name} · ${step.command}`);
    console.log('journeys:', plan.recipes.map(recipe => recipe.id).join(', ') || 'none');
    console.log('mutation sets:', plan.mutations.join(', ') || 'none');
    console.log(plan.review ? 'Independent grade and acceptance evidence required' : 'Independent grade and acceptance evidence not needed');
  } catch (error) {
    const blast = classifyGit(root, options);
    console.error('Large · verification selection could not be established; every check is required');
    console.error(...blast.reasons, error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
};
main();
