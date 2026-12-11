// git pre-commit: refuse one-way-door content (photos, DB, .env, keys, gate changes). Installed by `npm run setup:hooks`.
import { spawnSync } from 'node:child_process';
import { classifyStaged } from '../guard';
import { diffLines } from './staged';

const git = (...args: string[]) => spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).stdout;
const names = (filter: string) => git('diff', '--cached', '--name-only', `--diff-filter=${filter}`).split('\n').filter(Boolean);

const findings = classifyStaged(
  { paths: names('ACMR'), deleted: names('D'), ...diffLines(git('diff', '--cached', '-U0', '--no-color', '--no-ext-diff')) },
  process.env.QA_APPROVED_GATE_CHANGE === '1',
);
findings.forEach((f) => console.error(`pre-commit ${f.rule}${f.path ? ` ${f.path}` : ''}: ${f.reason}`));
process.exit(findings.length ? 1 : 0);
