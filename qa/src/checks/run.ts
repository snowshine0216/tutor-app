// I/O edge of `npm run verify:checks`: read every tracked or new (not ignored) code file, run the checks, report.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHECKS, formatFinding, runChecks } from './index';
import { isCode } from './types';

// The checks' own tests hold violations as fixtures on purpose. C5 also reads the ledger and the task list.
const LEDGER_INPUTS = ['CLAUDE.md', 'tasks/todo-qa.md'];
const SCANNED = (path: string) => (isCode(path) && !path.startsWith('qa/src/checks/')) || LEDGER_INPUTS.includes(path);

const root = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).stdout.trim();
const paths = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  .stdout.split('\n').filter((p) => p && SCANNED(p));
const files = paths.flatMap((path) => {
  try { return [{ path, text: readFileSync(join(root, path), 'utf8') }]; } catch { return []; } // deleted in the working tree
});

const findings = runChecks(CHECKS, files);
findings.forEach((x) => console.log(formatFinding(x)));
console.log(`verify:checks — ${CHECKS.map((c) => c.id).join(' ')} over ${files.length} files: ${findings.length ? `${findings.length} finding(s)` : 'clean'}`);
process.exit(findings.length ? 1 : 0);
