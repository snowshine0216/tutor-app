import { spawnSync } from 'node:child_process';
import { repoRoot } from '../checks/repo-files';
import { localMutateCommands } from './mutations';

const commands = localMutateCommands(process.argv.slice(2));
const cwd = repoRoot();
for (const { cmd, args } of commands) {
  const result = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: false });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
