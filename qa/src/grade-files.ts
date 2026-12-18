// I/O boundary for reproducible local requests and portable hosted authentication.
import { spawnSync } from 'node:child_process';
import { lstatSync, readlinkSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, isAbsolute, relative, resolve } from 'node:path';
import { evidenceCriteria, prepareGradeContext, sha256 } from './grade-context';
import { gradeBytes, type GradeBinding, type GradeContext } from './grade';
import { parse } from 'yaml';
import { isSignOff, type EvidenceFile } from './evidence';
import { acceptedFor, REGISTRY, isPolicyInput } from './acceptance';
import { latestRunDir, taskVerdict } from './task-verdict';

export const gradeGit = (root: string, ...args: string[]): string => {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`git ${args[0]} failed`);
  return result.stdout.trim();
};
export const gradePolicyDigest = (root: string): string => {
  const files = gradeGit(root, 'ls-files', '-z').split('\0').filter(Boolean).filter(isPolicyInput).sort();
  if (!files.length) throw new Error('no tracked grading policy');
  return sha256(gradeBytes(files.map((path) => {
    const file = resolve(root, path);
    if (lstatSync(file).isSymbolicLink()) return { path, link: readlinkSync(file) };
    return { path, digest: sha256(readFileSync(file)) };
  })));
};
export const gradeBinding = (root: string, task: string, builderId: string, base = 'origin/main'): GradeBinding => {
  const accepted = acceptedFor(readFileSync(resolve(root, REGISTRY), 'utf8'), task);
  const bytes = readFileSync(resolve(root, 'qa/evidence', task + '.yaml'), 'utf8');
  const criteria = evidenceCriteria(bytes, task, accepted);
  const changes = gradeGit(root, 'diff', '--name-only', '--no-renames', '-z', base + '...HEAD').split('\0');
  if (changes.some(isPolicyInput)) {
    const human = (parse(bytes) as EvidenceFile).acs.filter(a => a.kind === 'human');
    if (!human.length || human.some(a => !a.evidence.length || !a.evidence.every(ref =>
      ref.startsWith('parent: ') && isSignOff(ref.slice(8))))) throw new Error('policy changes require owner review');
  }
  return { task, candidate: gradeGit(root, 'rev-parse', 'HEAD'), policyDigest: gradePolicyDigest(root), builderId, criteria };
};

// Artifact references may not escape their root, including through symlinks.
const artifactReader = (root: string, run: string) => (path: string): Buffer | undefined => {
  const base = path.startsWith('@run/') ? run : root;
  const ref = path.startsWith('@run/') ? path.slice(5) : path;
  if (isAbsolute(ref)) throw new Error(`absolute grade artifact: ${path}`);
  const full = realpathSync(resolve(base, ref));
  const rel = relative(realpathSync(base), full);
  if (rel === '..' || rel.startsWith('../') || isAbsolute(rel) || !statSync(full).isFile()) throw new Error(`grade artifact escapes root or is not a file: ${path}`);
  return readFileSync(full);
};
export const localGradeContext = (root: string, binding: GradeBinding): GradeContext => {
  const result = taskVerdict(root, binding.task);
  if (!result || !result.verdict.ok || result.verdict.forParent.length) throw new Error(`UNPROVEN: task evidence not complete${result ? `: ${[...result.verdict.problems, ...result.verdict.forParent].join('; ')}` : ''}`);
  const run = latestRunDir(root);
  if (!run) throw new Error('UNPROVEN: no verify run');
  return prepareGradeContext({
    ...binding, runId: basename(run),
    evidenceBytes: readFileSync(resolve(root, 'qa/evidence', `${binding.task}.yaml`), 'utf8'),
    reportBytes: readFileSync(resolve(run, 'report.json'), 'utf8'), testsBytes: readFileSync(resolve(run, 'tests.json'), 'utf8'),
    readArtifact: artifactReader(root, run),
  });
};
