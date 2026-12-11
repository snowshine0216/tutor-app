// git pre-commit: refuse one-way-door content (photos, DB, .env, keys, gate changes). Installed by `npm run setup:hooks`.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { classifyStaged, isSyntheticPath, MEDIA } from '../guard';
import { diffLines } from './staged';

const git = (...args: string[]) => spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).stdout;
const staged = (path: string) => spawnSync('git', ['show', `:${path}`], { maxBuffer: 256 * 1024 * 1024 });
const names = (filter: string) => git('diff', '--cached', '--name-only', `--diff-filter=${filter}`).split('\n').filter(Boolean);
const dirOf = (p: string) => p.slice(0, p.lastIndexOf('/'));

// Synthetic media must match its folder's staged MANIFEST.json (review #13), so hash the staged blobs, not the files.
const paths = names('ACMR');
const synthetic = paths.filter((p) => MEDIA.test(p) && isSyntheticPath(p));
const blobSha = Object.fromEntries(synthetic.map((p) => [p, createHash('sha256').update(staged(p).stdout).digest('hex')]));
const manifests = Object.fromEntries([...new Set(synthetic.map(dirOf))].flatMap((dir) => {
  const r = staged(`${dir}/MANIFEST.json`);
  if (r.status !== 0) return [];
  const images = (JSON.parse(r.stdout.toString('utf8')) as { images?: { file: string; sha256: string }[] }).images ?? [];
  return [[dir, Object.fromEntries(images.map((e) => [e.file, e.sha256]))]];
}));

const findings = classifyStaged(
  { paths, deleted: names('D'), ...diffLines(git('diff', '--cached', '-U0', '--no-color', '--no-ext-diff')), manifests, blobSha },
  process.env.QA_APPROVED_GATE_CHANGE === '1',
);
findings.forEach((f) => console.error(`pre-commit ${f.rule}${f.path ? ` ${f.path}` : ''}: ${f.reason}`));
process.exit(findings.length ? 1 : 0);
