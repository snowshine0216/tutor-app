// I/O edge of `npm run guards [-- --next | -- R111]`.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readRepoFiles, repoRoot } from '../checks/repo-files';
import { isCode } from '../checks/types';
import { extract } from './extract';
import { LEDGER_FILE, parseLedger } from './ledger';
import { guardList, nextCorrection } from './list';

const root = repoRoot();
const [arg] = process.argv.slice(2);
if (arg !== undefined && !/^(--next|R\d+)$/.test(arg)) {
  console.error('usage: npm run guards [-- --next | -- R<n>]');
  process.exit(2);
}
const { guards } = extract(readRepoFiles(root, isCode));
// Numbers the frozen ledger used stay taken, for as long as the file is there.
const ledger = join(root, LEDGER_FILE);
const retired = existsSync(ledger) ? parseLedger(readFileSync(ledger, 'utf8')).map((r) => r.id) : [];
console.log(arg === '--next' ? nextCorrection(guards, retired) : guardList(guards, arg).join('\n'));
