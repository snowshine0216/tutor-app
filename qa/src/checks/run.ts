// I/O edge of `npm run verify:checks`: read every tracked or new (not ignored) code file, run the checks, report.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHECKS, formatFinding, runChecks } from './index';
import { MAP_PATH } from './coverage';
import { LEDGER_FILE } from './corrections';
import { architecture } from '../architecture';
import { isCode } from './types';

// All code, including qa/src/checks/ (index.ts decides which checks see the fixture holders). C5 and C8 read the
// ledger; C6 reads the verification map.
const DOC_INPUTS = [LEDGER_FILE, 'tasks/todo-qa.md', MAP_PATH];
const SCANNED = (path: string) => isCode(path) || DOC_INPUTS.includes(path);

const root = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).stdout.trim();
const paths = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  .stdout.split('\n').filter((p) => p && SCANNED(p));
const files = paths.flatMap((path) => {
  try { return [{ path, text: readFileSync(join(root, path), 'utf8') }]; } catch { return []; } // deleted in the working tree
});

const retained = readFileSync(join(root, 'qa/unused-exports.txt'), 'utf8').trim().split('\n');
const findings = [...runChecks(CHECKS, files), ...architecture(files, retained)];
findings.forEach((x) => console.log(formatFinding(x)));
console.log(`verify:checks — ${CHECKS.map((c) => c.id).join(' ')} C9 over ${files.length} files: ${findings.length ? `${findings.length} finding(s)` : 'clean'}`);
process.exit(findings.length ? 1 : 0);
