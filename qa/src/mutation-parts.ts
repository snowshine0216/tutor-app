// Pure: split `npm run mutate` into five named parts for parallel hosted mutation jobs.
const qaCmd = (files: readonly string[]) => `stryker run qa/stryker.config.json --mutate ${files.join(',')}`;

const QA_FILES = {
  'qa-1': ['qa/src/bash-env.ts', 'qa/src/bash-paths.ts', 'qa/src/journey-steps.ts', 'qa/src/checks/limits.ts', 'qa/src/guards/legacy.ts', 'qa/src/guards/drift.ts', 'qa/src/reconcile.ts', 'qa/src/guards/judge.ts',
    'qa/src/blast/level.ts', 'qa/src/blast/routes.ts', 'qa/src/blast/tests.ts'],
  'qa-2': ['qa/src/bash-data.ts', 'qa/src/shell-wrappers.ts', 'qa/src/evidence.ts', 'qa/src/bash-ancestors.ts', 'qa/src/guards/entries.ts', 'qa/src/guards/extract.ts', 'qa/src/checks/limits-provenance.ts',
    'qa/src/blast/report-proof.ts', 'qa/src/evidence-report.ts', 'qa/src/publication.ts'],
  'qa-3': ['qa/src/commands.ts', 'qa/src/bash-targets.ts', 'qa/src/checks/limits-measure.ts', 'qa/src/paths.ts', 'qa/src/guards/prove.ts', 'qa/src/guards/grade-proof.ts', 'qa/src/guards/ledger.ts',
    'qa/src/blast/reach.ts', 'qa/src/blast/imports.ts', 'qa/src/blast/policy.ts'],
  'qa-4': ['qa/src/bash-vars.ts', 'qa/src/bash-walk.ts', 'qa/src/shell-split.ts', 'qa/src/guards/compare.ts', 'qa/src/shell-quotes.ts', 'qa/src/bash-memo.ts', 'qa/src/checks/corrections.ts', 'qa/src/guards/report.ts',
    'qa/src/blast/selection.ts', 'qa/src/blast/mutations.ts', 'qa/src/blast/night.ts'],
} as const;

export const MUTATION_PARTS: Record<string, readonly string[]> = {
  rest: [
    'npm run -s mutate:reading',
    'stryker run shared/stryker.config.json',
    'stryker run backend/stryker.config.json',
  ],
  'qa-1': [qaCmd(QA_FILES['qa-1'])],
  'qa-2': [qaCmd(QA_FILES['qa-2'])],
  'qa-3': [qaCmd(QA_FILES['qa-3'])],
  'qa-4': [qaCmd(QA_FILES['qa-4'])],
};

export const PART_NAMES = Object.keys(MUTATION_PARTS);

export const partCommands = (name: string | undefined): readonly string[] | undefined =>
  name !== undefined && Object.hasOwn(MUTATION_PARTS, name) ? MUTATION_PARTS[name] : undefined;

export const runMutationPart = (args: readonly string[], exec: (command: string) => number): number => {
  const [name, ...extra] = args;
  const commands = extra.length === 0 ? partCommands(name) : undefined;
  if (!commands) return 2;
  for (const command of commands) {
    const code = exec(command);
    if (code !== 0) return code;
  }
  return 0;
};
