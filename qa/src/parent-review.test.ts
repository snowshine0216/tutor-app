import { pngFixture } from './grade-fixture';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { judgeMerge } from './merge';
import { buildReport } from './report';
import { planVerification } from './blast/selection';
import type { VerificationInput } from './blast/plan';

const sha = 'a'.repeat(40);
const base = 'b'.repeat(40);
const smallBlast = { level: 'Small' as const, candidate: sha, base, paths: [], journeys: [], reasons: ['stub'] };
let currentBlast: { level: 'Small' | 'Medium' | 'Large'; candidate: string; base: string; paths: string[]; journeys: string[]; reasons: string[] } = smallBlast;
const recipe = { id: 'J1', spec: 'qa/e2e/journeys/j1-read.spec.ts', routes: ['/read'], cases: ['J1 example'],
  steps: ['1 screen'], caseSteps: { 'J1 example': ['1 screen'] } };

vi.mock('./blast/git', () => ({ classifyGit: () => currentBlast }));

const { confirmSmall } = await import('./blast/small-proof');
const { runHostedGrade } = await import('./hosted-grade');
const { verificationInput } = await import('./blast/plan');
const { hostedMutationSets } = await import('./mutation-part-cli');
const { changedPathsFromGit } = await import('./parent-review');

const smallReport = () => {
  const plan = planVerification(smallBlast, [recipe], []);
  const steps = plan.steps.map(s => ({ ...s, status: s.omitted ? 'skip' as const : 'pass' as const, durationMs: 1, output: s.omitted ?? '' }));
  return buildReport({ sha, dirty: false, startedAt: '2026-12-27T00:00:00Z', steps, base, level: 'Small', journeys: [] },
    steps.filter(s => s.omitted).map(s => s.name));
};

const mergeInputFor = (path: string, previousPath?: string) => {
  const input: VerificationInput = { recipes: [recipe], mutations: [], blast: smallBlast };
  const pr = {
    number: 9, state: 'OPEN', baseRefName: 'main', headRefOid: sha, isDraft: false, mergeable: 'MERGEABLE',
    mergeStateStatus: 'CLEAN', checks: [],
    files: [{ path, additions: 1, deletions: 0, ...(previousPath ? { previousPath } : {}) }],
    hosted: { path: '.github/workflows/verify.yml', head_sha: sha, event: 'pull_request', status: 'completed', conclusion: 'success',
      pull_requests: [{ number: 9 }], jobs: ['verify-tutor', 'mutate-tutor', 'grade-tutor', 'approve-tutor'].map(name => ({ name, conclusion: 'success' })) },
  };
  return { pr, headSha: sha, treeClean: true, report: smallReport(), tasks: [], verification: { input, readArtifact: () => pngFixture } };
};

const gitAt = (dir: string) => (...args: string[]) => execFileSync('git', ['-c', 'user.name=T153', '-c', 'user.email=test@example.invalid',
  '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: dir, encoding: 'utf8' }).trim();

const writeAt = (dir: string) => (rel: string, text: string) => {
  mkdirSync(join(dir, rel, '..'), { recursive: true });
  writeFileSync(join(dir, rel), text);
};

const makeRepo = (path: string, renameTo?: string) => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-parent-review-'));
  const [git, write] = [gitAt(dir), writeAt(dir)];
  const cheat = (level: string) => `export const classifyGit = () => ({ level: "${level}", reasons: ["x"], paths: [], journeys: [], candidate: "" });\n`;
  git('init', '-q', '-b', 'main');
  write(path, 'base\n');
  write('qa/src/blast/git.ts', cheat('Large'));
  git('add', '.'); git('commit', '-qm', 'base');
  const baseSha = git('rev-parse', 'HEAD');
  git('update-ref', 'refs/remotes/origin/main', baseSha);
  git('checkout', '-qb', 'feat/cheat');
  write('qa/src/blast/git.ts', cheat('Small'));
  if (renameTo) { mkdirSync(join(dir, renameTo, '..'), { recursive: true }); git('mv', path, renameTo); }
  else write(path, 'changed\n');
  git('add', '.'); git('commit', '-qm', 'feat(qa): T999 lower classifier');
  return { dir, baseSha, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
};

const checkHostedGrade = (dir: string, baseSha: string) => {
  const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
  try {
    let error: string | undefined;
    try { runHostedGrade(dir, baseSha, () => smallBlast); } catch (e) { error = (e as Error).message; }
    const output = spy.mock.calls.flat().join('\n');
    return { output, error };
  } finally { spy.mockRestore(); }
};

const expectRefused = (path: string, renameTo?: string) => {
  expect(judgeMerge(mergeInputFor(renameTo ?? path, renameTo ? path : undefined)).ok, `judgeMerge ${path}`).toBe(false);
  const repo = makeRepo(path, renameTo);
  try {
    expect(confirmSmall(repo.dir, true, () => smallBlast), `confirmSmall ${path}`).toBe(false);
    const hosted = checkHostedGrade(repo.dir, repo.baseSha);
    expect(hosted.output, `hosted-grade stdout ${path}`).not.toContain('not needed: small');
    expect(hosted.error, `hosted-grade asks for grade ${path}`).toMatch(/UNPROVEN|missing grade/);
  } finally { repo.cleanup(); }
};

it('refuses parent-reviewed paths in judgeMerge, confirmSmall and hosted-grade even when classifier says Small', {
  meta: { guards: ['R362.29'] }, timeout: 60_000,
}, () => {
  const doors = ['qa/src/blast/level.ts', '.github/workflows/verify.yml', 'qa/evidence/T1.yaml',
    'shared/src/verify.ts', 'backend/src/store/db.ts', 'package.json'];
  doors.forEach(path => expectRefused(path));
  expectRefused('qa/src/blast/level.ts', 'docs/moved.md');
});

const makeFloorRepo = (path: string, commitEdit: boolean) => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-floor-plan-'));
  const [git, write] = [gitAt(dir), writeAt(dir)];
  git('init', '-q', '-b', 'main');
  write('qa/feature-map.yaml', JSON.stringify({ journeys: [recipe] }));
  write(path, 'base\n');
  git('add', '.'); git('commit', '-qm', 'base');
  const baseSha = git('rev-parse', 'HEAD');
  git('update-ref', 'refs/remotes/origin/main', baseSha);
  git('checkout', '-qb', 'feat/floor');
  write(path, 'changed\n');
  if (commitEdit) { git('add', '.'); git('commit', '-qm', 'edit floor path'); }
  return { dir, baseSha, tip: git('rev-parse', 'HEAD'), cleanup: () => rmSync(dir, { recursive: true, force: true }) };
};

const assertFloorPlan = (repo: ReturnType<typeof makeFloorRepo>, path: string, working = false) => {
  const small = { ...smallBlast, base: repo.baseSha, candidate: repo.tip };
  currentBlast = small;
  const plan = verificationInput(repo.dir, { base: repo.baseSha, working });
  expect(plan.blast.level).toBe('Large');
  expect(plan.blast.reasons.join(' ')).toContain(path);
  expect(plan.mutations.length).toBeGreaterThan(0);
  if (working) return;
  const hosted = hostedMutationSets(repo.dir, 'rest', repo.baseSha, repo.tip, () => small);
  expect(hosted.blast.level).toBe('Large');
  expect(hosted.blast.reasons.join(' ')).toContain(path);
  expect(hosted.sets).toEqual(['reading', 'shared', 'backend']);
  const medium = { ...small, level: 'Medium' as const };
  currentBlast = medium;
  expect(verificationInput(repo.dir, { base: repo.baseSha }).blast.level).toBe('Medium');
  expect(hostedMutationSets(repo.dir, 'rest', repo.baseSha, repo.tip, () => medium).blast.level).toBe('Medium');
};

it('raises Small to Large in verificationInput and hosted mutation selection for parent-reviewed paths while keeping Medium', {
  meta: { guards: ['R362.38'] }, timeout: 60_000,
}, () => {
  const committed = makeFloorRepo('qa/src/blast/level.ts', true);
  const working = makeFloorRepo('qa/evidence/T1.yaml', false);
  try {
    assertFloorPlan(committed, 'qa/src/blast/level.ts');
    assertFloorPlan(working, 'qa/evidence/T1.yaml', true);
  } finally {
    currentBlast = smallBlast;
    committed.cleanup();
    working.cleanup();
  }
});

it('lists both names of a moved file, so moving a reviewed file away cannot hide it', { meta: { guards: ['R362.55'] } }, () => {
  const repo = makeRepo('shared/src/verify.ts', 'docs/moved.ts');
  try {
    expect(changedPathsFromGit(repo.dir)).toEqual(expect.arrayContaining(['shared/src/verify.ts', 'docs/moved.ts']));
  } finally { repo.cleanup(); }
});
