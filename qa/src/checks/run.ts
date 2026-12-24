// I/O edge of `npm run verify:checks`: read every tracked or new (not ignored) code file, run the checks, report.
// With QA_CHECKS_OUT set (by verify), each check's own result is recorded there.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeNoFollow } from '../check-contain';
import { CHECKS, formatFinding, runEach } from './index';
import { MAP_PATH } from './coverage';
import { architecture } from '../architecture';
import { BASELINE_PATH, fixedEntries } from './limits';
import { readRepoFiles, repoRoot } from './repo-files';
import { baseSnapshot } from './snapshot';
import { isCode } from './types';

// All code, including qa/src/checks/ (index.ts decides which checks see the fixture holders). C6 reads the map.
const DOC_INPUTS = [MAP_PATH, BASELINE_PATH];
const SCANNED = (path: string) => path.startsWith('@base/') || isCode(path) || DOC_INPUTS.includes(path);

const root = repoRoot();
const files = readRepoFiles(root, SCANNED);

const retained = readFileSync(join(root, 'qa/unused-exports.txt'), 'utf8').trim().split('\n');
const notes: string[] = [];
const ran = [
  ...runEach(CHECKS, files, baseSnapshot(root, files), (id, text) => notes.push(`${id} note  ${text}`)),
  { id: 'C9', findings: architecture(files, retained) },
];
const findings = ran.flatMap((r) => r.findings);
process.stdout.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EPIPE') throw error;
});
findings.forEach((x) => console.log(formatFinding(x)));
[...notes, ...fixedEntries(files).map((x) => `C10 note  ${x}`)].forEach((x) => console.log(x)); // not failures
console.log(`verify:checks — ${ran.map((r) => r.id).join(' ')} over ${files.length} files: ${findings.length ? `${findings.length} finding(s)` : 'clean'}`);
const executions = ran.map((r) => ({ id: r.id, status: r.findings.length ? 'failed' : 'passed' }));
if (process.env.QA_CHECKS_OUT) writeNoFollow(process.env.QA_CHECKS_OUT, `${JSON.stringify(executions, null, 1)}\n`);
process.exitCode = findings.length ? 1 : 0;
