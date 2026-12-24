// Thin CLI edge of `npm run -s mutate:part -- <name>`: run one mutation part and stop at the first failure.
import { spawnSync } from 'node:child_process';
import { PART_NAMES, runMutationPart } from './mutation-parts';

const root = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).stdout.trim() || process.cwd();
const args = process.argv.slice(2);
const code = runMutationPart(args, (command) =>
  spawnSync(command, { cwd: root, stdio: 'inherit', shell: true }).status ?? 1,
);
if (code === 2 && (args.length !== 1 || !PART_NAMES.includes(args[0]))) {
  console.error(`usage: npm run -s mutate:part -- <${PART_NAMES.join('|')}>`);
}
process.exit(code);
