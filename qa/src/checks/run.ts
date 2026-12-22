// I/O edge of `npm run verify:checks`: read every tracked or new (not ignored) code file, run the checks, report.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHECKS, formatFinding, runChecks } from './index';
import { MAP_PATH } from './coverage';
import { LEDGER_FILE } from './corrections';
import { architecture } from '../architecture';
import { BASELINE_PATH, baselinePaths, fixedEntries } from './limits';
import { readBaseFiles, readRepoFiles, repoRoot } from './repo-files';
import { isCode } from './types';

// All code, including qa/src/checks/ (index.ts decides which checks see the fixture holders). C5 and C8 read the
// ledger; C6 reads the verification map.
const DOC_INPUTS = [LEDGER_FILE, 'tasks/todo-qa.md', MAP_PATH, BASELINE_PATH];
const SCANNED = (path: string) => path.startsWith('@base/') || isCode(path) || DOC_INPUTS.includes(path);

const root = repoRoot();
const files = readRepoFiles(root, SCANNED);

const retained = readFileSync(join(root, 'qa/unused-exports.txt'), 'utf8').trim().split('\n');
const baseCopies = readBaseFiles(root, baselinePaths(files)); // C10's provenance input; every other check ignores it
const findings = [...runChecks(CHECKS, files, baseCopies), ...architecture(files, retained)];
findings.forEach((x) => console.log(formatFinding(x)));
fixedEntries(files).forEach((x) => console.log(`C10 note  ${x}`)); // not a failure
console.log(`verify:checks — ${CHECKS.map((c) => c.id).join(' ')} C9 over ${files.length} files: ${findings.length ? `${findings.length} finding(s)` : 'clean'}`);
process.exit(findings.length ? 1 : 0);
