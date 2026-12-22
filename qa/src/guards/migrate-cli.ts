// I/O edge of the migration: `npx tsx qa/src/guards/migrate-cli.ts` runs the four suites to locate every case, then
// rewrites the bound test and check files. It writes nothing when anything cannot be annotated.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { LEDGER_FILE, parseLedger } from '../checks/corrections';
import { readRepoFiles, repoRoot } from '../checks/repo-files';
import { isCode } from '../checks/types';
import { migrate, type LocatedRow } from './migrate';

type Located = { fullName: string; location?: { line: number; column: number } };
type Report = { testResults: { name: string; assertionResults: Located[] }[] };

const root = repoRoot();
const out = mkdtempSync(join(tmpdir(), 'guards-migrate-'));
const read = (path: string) => readFileSync(join(root, path), 'utf8');

const rowsOf = (report: Report): LocatedRow[] => report.testResults.flatMap((f) => f.assertionResults.flatMap(
  (a) => (a.location ? [{ file: relative(root, f.name), name: a.fullName, ...a.location }] : []),
));

// A failing test still has a name and a location (parity fails until the migration has run), so only a suite that wrote no
// report stops the run. A file that did not load has no rows and is reported as `no run row`.
const suite = (workspace: string) => new Promise<LocatedRow[]>((resolve, reject) => {
  const file = join(out, `${workspace}.json`);
  const args = [join(root, 'node_modules/vitest/vitest.mjs'), 'run', '--reporter=json', '--includeTaskLocation', `--outputFile=${file}`];
  spawn(process.execPath, args, { cwd: join(root, workspace), stdio: 'ignore' }).on('error', reject).on('close', () => (
    existsSync(file) ? resolve(rowsOf(JSON.parse(readFileSync(file, 'utf8')))) : reject(new Error(`the ${workspace} suite wrote no report`))
  ));
});

const { workspaces } = JSON.parse(read('package.json')) as { workspaces: string[] };
const run = (await Promise.all(workspaces.map(suite)).finally(() => rmSync(out, { recursive: true, force: true }))).flat();
const { changed, problems, siblings } = migrate({
  files: readRepoFiles(root, isCode), ledger: parseLedger(read(LEDGER_FILE)),
  bindings: JSON.parse(read('qa/correction-cases.json')), run,
});
changed.forEach((f) => writeFileSync(join(root, f.path), f.text));
siblings.forEach((s) => console.log(`unbound sibling  ${s}`));
problems.forEach((p) => console.log(`problem  ${p}`));
console.log(`migrate: ${changed.length} file(s) changed, ${siblings.length} unbound sibling(s), ${problems.length} problem(s)`);
process.exit(problems.length ? 1 : 0);
