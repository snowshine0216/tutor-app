// Thin CLI edge of `npm run -s mutate:part -- <name>`: run one mutation part and stop at the first failure.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyGit } from './blast/git';
import { commandsFor, parcel, selectedMutations } from './blast/mutations';
import { applyParentReviewFloor, ciBase } from './blast/plan';
import { PART_NAMES, runMutationPart } from './mutation-parts';

export const hostedMutationSets = (root: string, part: string, base: string, expectedSha: string | undefined, classify = classifyGit) => {
  const blast = applyParentReviewFloor(root, classify(root, { base }), { base });
  if (blast.candidate !== expectedSha) throw new Error('unexpected mutation candidate');
  return { blast, sets: parcel(part, selectedMutations(blast.level, blast.paths)) };
};

const hosted = (root: string, args: readonly string[], run: (command: string) => number) => {
  const [part] = args;
  if (args.length !== 1 || !PART_NAMES.includes(part)) return 2;
  const { blast, sets } = hostedMutationSets(root, part, ciBase(), process.env.TUTOR_HEAD);
  if (!sets.length) console.log(blast.level === 'Small' ? 'not needed: small' : 'No mutation set touched in this part');
  for (const command of sets.flatMap(commandsFor)) {
    const status = run(command);
    if (status !== 0) return status;
  }
  return 0;
};

const isMain = !!process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).stdout.trim() || process.cwd();
  const args = process.argv.slice(2);
  const run = (command: string) => spawnSync(command, { cwd: root, stdio: 'inherit', shell: true }).status ?? 1;
  const code = process.env.GITHUB_EVENT_NAME === 'pull_request' ? hosted(root, args, run) : runMutationPart(args, run);
  if (code === 2 && (args.length !== 1 || !PART_NAMES.includes(args[0]))) {
    console.error(`usage: npm run -s mutate:part -- <${PART_NAMES.join('|')}>`);
  }
  process.exit(code);
}
