// I/O edge of `npm run evidence:log -- <name> '<command>'`: run the command from the repo root and write
// qa/evidence/logs/<name>.txt with the commit, the tree state and the command's own exit code.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { dirtyOutsideEvidence, logText } from './runfiles';

const [name, command] = process.argv.slice(2);
if (!name || !/^[\w.-]+$/.test(name) || !command) { console.error("usage: npm run evidence:log -- <name> '<command>'"); process.exit(2); }

const git = (...args: string[]) => spawnSync('git', args, { encoding: 'utf8' }).stdout.trim();
const root = git('rev-parse', '--show-toplevel');
const dirty = dirtyOutsideEvidence(spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).stdout);
if (dirty.length) { console.error(`commit first; a log from a dirty tree proves nothing: ${dirty.join(', ')}`); process.exit(1); }

const sha = git('rev-parse', 'HEAD');
const r = spawnSync(command, { cwd: root, shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const output = `${r.stdout ?? ''}${r.stderr ?? ''}`;
const path = join(root, 'qa', 'evidence', 'logs', `${name}.txt`);
mkdirSync(join(root, 'qa', 'evidence', 'logs'), { recursive: true });
writeFileSync(path, logText({ sha, dirty: false, at: new Date().toISOString(), command, exit: r.status, output }));
process.stdout.write(`${output}\nexit ${r.status} → ${path}\n`);
