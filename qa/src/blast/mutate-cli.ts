import { spawnSync } from 'node:child_process';
import { repoRoot } from '../checks/repo-files';
import { commandsFor } from './mutations';

const sets = process.argv.slice(2).map(commandsFor);
if (!sets.length || sets.some(set => !set.length)) throw new Error('Invalid mutation set');
for (const command of sets.flat()) {
  const result = spawnSync(command, { cwd: repoRoot(), stdio: 'inherit', shell: true });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
