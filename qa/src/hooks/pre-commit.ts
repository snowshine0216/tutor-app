// git pre-commit: refuse one-way-door content (photos, DB, .env, keys, gate changes). Installed by `npm run setup:hooks`.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classifyStaged, generatorFor, isSyntheticPath, manifestEntries, MEDIA } from '../guard';
import { diffLines } from './staged';
import { stagedGuardDrift } from './staged-guards';

// Raw UTF-8 paths: git quotes non-ASCII names by default, and "docs/\347…jpg" no longer ends in .jpg (T57).
const git = (...args: string[]) => spawnSync('git', ['-c', 'core.quotePath=false', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).stdout;
const staged = (path: string) => spawnSync('git', ['show', `:${path}`], { maxBuffer: 256 * 1024 * 1024 });
const names = (filter: string) => git('diff', '--cached', '--name-only', '-z', `--diff-filter=${filter}`).split('\0').filter(Boolean);
const dirOf = (p: string) => p.slice(0, p.lastIndexOf('/'));

// Synthetic media must match its folder's staged MANIFEST.json (review #13), so hash the staged blobs, not the files.
const paths = names('ACMR');
const synthetic = paths.filter((p) => MEDIA.test(p) && isSyntheticPath(p));
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const blobSha = Object.fromEntries(synthetic.map((p) => [p, sha(staged(p).stdout)]));

// QD16: run each folder's fixed generator into a temp folder and hash what it writes; a staged file must match it.
const regenerate = (dir: string, generator: string | undefined): [string, string][] => {
  if (!generator) return [];
  const out = mkdtempSync(join(tmpdir(), 'qa-regen-'));
  try {
    const indexed = staged(generator);
    if (indexed.status !== 0) return [];
    const r = spawnSync('python3', ['-', '--out', out], { input: indexed.stdout, cwd: out, encoding: 'utf8' });
    if (r.status !== 0) { console.error(`pre-commit: ${generator} failed: ${(r.stderr ?? '').slice(-300)}`); return []; }
    return readdirSync(out).filter((f) => MEDIA.test(f)).map((f) => [`${dir}/${f}`, sha(readFileSync(join(out, f)))]);
  } finally { rmSync(out, { recursive: true, force: true }); }
};
const byDir = new Map(synthetic.map((p) => [dirOf(p), p] as const));
const regenerated = Object.fromEntries([...byDir].flatMap(([dir, p]) => regenerate(dir, generatorFor(p))));
const manifests = Object.fromEntries([...new Set(synthetic.map(dirOf))].flatMap((dir) => {
  const r = staged(`${dir}/MANIFEST.json`);
  if (r.status !== 0) return [];
  return [[dir, manifestEntries(JSON.parse(r.stdout.toString('utf8')))]];
}));

const findings = classifyStaged(
  { paths, deleted: names('D'), ...diffLines(git('diff', '--cached', '-U0', '--no-color', '--no-ext-diff')), manifests, blobSha, regenerated, drifted: stagedGuardDrift(process.cwd()) },
  process.env.QA_APPROVED_GATE_CHANGE === '1',
);
findings.forEach((f) => console.error(`pre-commit ${f.rule}${f.path ? ` ${f.path}` : ''}: ${f.reason}`));
process.exit(findings.length ? 1 : 0);
