// Prints the C10 baseline for a checkout: `npm run limits:baseline -- <root>`. Generate it from a clean origin/main
// worktree, never from this branch, so that violations the branch introduced are not baselined.
import { formatEntry, measureAll, inScope } from './limits';
import { readRepoFiles, repoRoot } from './repo-files';

const root = repoRoot(process.argv[2]);
const lines = measureAll(readRepoFiles(root, inScope)).map(formatEntry).sort();
console.log(lines.join('\n'));
