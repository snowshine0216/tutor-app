import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { hostedReportProblems } from './hosted-report';
import { buildReport, type Step } from './report';
import { exampleJourney, exampleProof, pngFixture } from './grade-fixture';
import { VERIFY_STEPS } from './steps';

const SHA = 'a'.repeat(40);
const CLI = fileURLToPath(new URL('./hosted-report-cli.ts', import.meta.url));
const TSX = fileURLToPath(new URL('../../node_modules/.bin/tsx', import.meta.url));

const baseSteps = (): Step[] => VERIFY_STEPS.map((s) => ({
  ...s, status: s.name === 'mutate' ? 'skip' : 'pass', durationMs: 1, output: '',
}));
const good = () => buildReport({ sha: SHA, dirty: false, startedAt: '2026-12-24T00:00:00.000Z', steps: baseSteps() });

const withSteps = (steps: Step[], over: Partial<ReturnType<typeof good>> = {}) => ({
  ...buildReport({ sha: SHA, dirty: false, startedAt: '2026-12-24T00:00:00.000Z', steps }),
  ...over,
});

const BAD_CASES: readonly [string, unknown, RegExp][] = [
  ['missing step', withSteps(baseSteps().filter((s) => s.name !== 'build')), /missing step "build"/],
  ['second skipped step', withSteps(baseSteps().map((s) => (s.name === 'e2e' ? { ...s, status: 'skip' } : s))), /skipped/],
  ['failed step', withSteps(baseSteps().map((s) => (s.name === 'test' ? { ...s, status: 'fail' } : s))), /failed/],
  ['dirty tree', { ...good(), dirty: true }, /dirty/],
  ['another commit', { ...good(), sha: 'b'.repeat(40) }, /commit/],
  ['extra step', withSteps([...baseSteps(), { name: 'extra', command: 'x', status: 'pass', durationMs: 0, output: '' }]), /unexpected step "extra"/],
  ['duplicate step', withSteps([...baseSteps(), baseSteps()[0]]), /duplicate step "checks"/],
  ['out of order steps', withSteps([baseSteps()[1], baseSteps()[0], ...baseSteps().slice(2)]), /out of order/],
  ['ok true with skipped mutate', { ...good(), ok: true }, /report\.ok must be false/],
  ['no report file at all', undefined, /no verify report found/],
  ['full pass without any skip', withSteps(baseSteps().map((s) => ({ ...s, status: 'pass' }))), /QA_MUTATE_ELSEWHERE=1 was not applied/],
];

const hostedFixture = (dir: string, latest: string) => {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  mkdirSync(join(dir, 'qa'));
  writeFileSync(join(dir, 'qa/feature-map.yaml'), exampleProof('unused').get('qa/feature-map.yaml')!);
  git('add', '.');
  git('-c', 'user.name=Tutor Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false',
    '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'fixture');
  const sha = git('rev-parse', 'HEAD');
  writeFileSync(join(dir, 'screen.png'), pngFixture);
  const report = { ...good(), level: 'Large', sha, base: sha, journeys: [exampleJourney] };
  const env = { ...process.env, TUTOR_HEAD: sha, TUTOR_BASE_SHA: sha };
  return { report, runCli: () => spawnSync(TSX, [CLI, latest], { cwd: dir, env, encoding: 'utf8' }) };
};

describe('hostedReportProblems', () => {
  it('accepts a clean hosted report with only mutate skipped and every step in order', { meta: { guards: ['R275.7'] } }, () => {
    expect(hostedReportProblems(good(), SHA)).toEqual([]);
  });

  it.each(BAD_CASES)('refuses %s', { meta: { guards: ['R275.8'], cases: [
    'hostedReportProblems refuses missing step',
    'hostedReportProblems refuses second skipped step',
    'hostedReportProblems refuses failed step',
    'hostedReportProblems refuses dirty tree',
    'hostedReportProblems refuses another commit',
    'hostedReportProblems refuses extra step',
    'hostedReportProblems refuses duplicate step',
    'hostedReportProblems refuses out of order steps',
    'hostedReportProblems refuses ok true with skipped mutate',
    'hostedReportProblems refuses no report file at all',
    'hostedReportProblems refuses full pass without any skip',
  ] } }, (_label, report, pattern) => {
    const problems = hostedReportProblems(report, SHA);
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.join('\n')).toMatch(pattern);
  });

  it('CLI exits 0 on valid report and 1 when missing or invalid', { timeout: 60_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-hosted-report-'));
    try {
      const latest = join(dir, 'latest');
      const { runCli, report } = hostedFixture(dir, latest);
      expect(runCli().status).toBe(1);
      writeFileSync(latest, `${dir}\n`);
      expect(runCli().status).toBe(1);
      writeFileSync(join(dir, 'report.json'), JSON.stringify(report));
      expect(runCli().status).toBe(0);
      writeFileSync(join(dir, 'report.json'), JSON.stringify({ ...report, ok: true, skipped: [],
        steps: report.steps.map(step => ({ ...step, status: 'pass' })) }));
      const res = runCli();
      expect(res.status).toBe(1);
      expect(res.stderr).toContain('incorrect skipped steps');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

it('rejects non-PNG screenshot bytes in the hosted report', { meta: { guards: ['R362.65'] }, timeout: 60_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-hosted-png-'));
  try {
    const latest = join(dir, 'latest');
    const { report, runCli } = hostedFixture(dir, latest);
    writeFileSync(latest, dir);
    writeFileSync(join(dir, 'report.json'), JSON.stringify(report));
    writeFileSync(join(dir, 'screen.png'), '{}');
    const rejected = runCli();
    expect.soft(rejected.status).toBe(1);
    expect(rejected.stderr).toContain('invalid PNG screenshot screen.png');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

it('refuses a coherent all-passing report when hosted mutation had to be delegated', { meta: { guards: ['R362.66'] } }, () => {
  const sha = SHA;
  const recipes = [{ id: 'J1', spec: 'qa/e2e/journeys/j1-read.spec.ts', routes: ['/read'],
    cases: ['J1 example'], steps: ['1 screen'], caseSteps: { 'J1 example': ['1 screen'] } }];
  const input = { blast: { level: 'Large' as const, candidate: sha, base: sha, reasons: [], paths: [], journeys: [] }, recipes, mutations: [] };
  const full = { ...withSteps(baseSteps().map(step => ({ ...step, status: 'pass' }))),
    level: 'Large', base: sha, journeys: [exampleJourney] };
  expect(full).toMatchObject({ ok: true, skipped: [], failed: [] });
  const problems = hostedReportProblems(full, sha, { input, readArtifact: () => pngFixture });
  expect(problems).toContain('verification step "mutate" does not match its required command, order or result');
});
