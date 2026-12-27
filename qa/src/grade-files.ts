// I/O boundary for reproducible local requests and portable hosted authentication.
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readlinkSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, isAbsolute, relative, resolve } from 'node:path';
import { evidenceCriteria, prepareGradeContext, sha256 } from './grade-context';
import { gradeBytes, type GradeBinding, type GradeContext } from './grade';
import { parse } from 'yaml';
import { isSignOff, type EvidenceFile } from './evidence';
import { acceptedFor, REGISTRY, isPolicyInput } from './acceptance';
import { latestRunDir, taskVerdict } from './task-verdict';
import { readBaseTree, readTree } from './checks/repo-files';
import { verificationProof } from './blast/proof-files';
import { isGuardInput } from './guards/judge';

export const gradeGit = (root: string, ...args: string[]): string => {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`git ${args[0]} failed`);
  return result.stdout.trim();
};
const VERDICT_PATH = /^qa\/verdicts\/(T\d+[a-z]?)\.json$/;
export const gradePolicyDigest = (root: string): string => {
  const files = gradeGit(root, 'ls-files', '-z').split('\0').filter(Boolean).filter(isPolicyInput).sort();
  if (!files.length) throw new Error('no tracked grading policy');
  return sha256(gradeBytes(files.map((path) => {
    const file = resolve(root, path);
    if (lstatSync(file).isSymbolicLink()) return { path, link: readlinkSync(file) };
    return { path, digest: sha256(readFileSync(file)) };
  })));
};
export const gradeBinding = (
  root: string,
  task: string,
  builderId: string,
  base = 'refs/remotes/origin/main',
  candidate = gradeGit(root, 'rev-parse', 'HEAD'),
): GradeBinding => {
  const accepted = acceptedFor(readFileSync(resolve(root, REGISTRY), 'utf8'), task);
  const bytes = readFileSync(resolve(root, 'qa/evidence', task + '.yaml'), 'utf8');
  const criteria = evidenceCriteria(bytes, task, accepted);
  const changes = gradeGit(root, 'diff', '--name-only', '--no-renames', '-z', base + '...' + candidate).split('\0');
  if (changes.some(isPolicyInput)) {
    const human = (parse(bytes) as EvidenceFile).acs.filter(a => a.kind === 'human');
    if (!human.length || human.some(a => !a.evidence.length || !a.evidence.every(ref =>
      ref.startsWith('parent: ') && isSignOff(ref.slice(8))))) throw new Error('policy changes require owner review');
  }
  return { task, candidate, policyDigest: gradePolicyDigest(root), builderId, criteria };
};

const parseSignedGradesEnv = (raw: string | undefined): Record<string, unknown> => {
  if (!raw || !raw.trim()) return {};
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error('UNPROVEN: malformed TUTOR_SIGNED_GRADES JSON'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('UNPROVEN: TUTOR_SIGNED_GRADES must be a JSON object');
  return parsed as Record<string, unknown>;
};

export const loadPublishedGrades = (root: string, tasks: readonly string[], rawEnv?: string): { candidate: string; envelopes: Record<string, unknown> } => {
  const head = gradeGit(root, 'rev-parse', 'HEAD');
  const parents = gradeGit(root, 'show', '-s', '--format=%P', head).split(/\s+/).filter(Boolean);
  if (parents.length === 1) {
    const changed = gradeGit(root, 'diff', '--no-renames', '--name-only', parents[0]!, head).split('\n').filter(Boolean);
    if (changed.length > 0 && changed.every((p) => VERDICT_PATH.test(p))) {
      const taskSet = new Set(tasks);
      for (const file of changed) {
        const task = file.match(VERDICT_PATH)?.[1] ?? '';
        if (!taskSet.has(task)) throw new Error(`UNPROVEN: unexpected verdict file ${file} for unreferenced task ${task}`);
      }
      const envelopes: Record<string, unknown> = {};
      for (const task of tasks) {
        const verdictFile = resolve(root, 'qa/verdicts', `${task}.json`);
        if (!existsSync(verdictFile)) throw new Error(`UNPROVEN: ${task}: missing committed grade qa/verdicts/${task}.json`);
        try { envelopes[task] = JSON.parse(readFileSync(verdictFile, 'utf8')); }
        catch { throw new Error(`UNPROVEN: ${task}: malformed JSON in qa/verdicts/${task}.json`); }
      }
      return { candidate: parents[0]!, envelopes };
    }
  }
  return { candidate: head, envelopes: parseSignedGradesEnv(rawEnv) };
};

// The builder id comes from TUTOR_BUILDER_ID, else from the statement itself. The reviewer id is only ever the
// statement's own reviewer.id (self-declared; the grade check requires it to differ from the builder).
export const resolvePublishedBuilder = (envelope: unknown, envBuilderId: string | undefined): string => {
  const stmt = (envelope && typeof envelope === 'object' ? (envelope as { statement?: unknown }).statement : undefined) as { builderId?: unknown } | undefined;
  return envBuilderId?.trim() || (typeof stmt?.builderId === 'string' ? stmt.builderId : '');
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
// Both sides come from Git: the graded commit, never the checkout, and its merge base with origin/main.
const guardSources = (root: string, candidate: string) =>
  ({ candidate: readTree(root, candidate, isGuardInput), base: readBaseTree(root, isGuardInput, candidate)?.tree });

export const localGradeContext = (root: string, binding: GradeBinding): GradeContext => {
  const result = taskVerdict(root, binding.task, binding.candidate);
  if (!result || !result.verdict.ok || result.verdict.forParent.length) throw new Error(`UNPROVEN: task evidence not complete${result ? `: ${[...result.verdict.problems, ...result.verdict.forParent].join('; ')}` : ''}`);
  const run = latestRunDir(root);
  if (!run) throw new Error('UNPROVEN: no verify run');
  return prepareGradeContext({
    ...binding, verification: verificationProof(root, run, { candidate: binding.candidate }),
    runId: basename(run), sources: guardSources(root, binding.candidate),
    evidenceBytes: readFileSync(resolve(root, 'qa/evidence', `${binding.task}.yaml`), 'utf8'),
    reportBytes: readFileSync(resolve(run, 'report.json'), 'utf8'), testsBytes: readFileSync(resolve(run, 'tests.json'), 'utf8'),
    readArtifact: artifactReader(root, run),
  });
};
