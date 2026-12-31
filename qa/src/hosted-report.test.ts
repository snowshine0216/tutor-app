import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { hostedReportProblems, hostedTestsProblems } from './hosted-report';
import { renderHostedSummary } from './hosted-summary';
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

const hostedFixture = (dir: string, latest: string, withPolicy = false) => {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  mkdirSync(join(dir, 'qa'));
  writeFileSync(join(dir, 'qa/feature-map.yaml'), exampleProof('unused').get('qa/feature-map.yaml')!);
  if (withPolicy) writeFileSync(join(dir, 'qa/blast-policy.json'), readFileSync(new URL('../blast-policy.json', import.meta.url), 'utf8'));
  git('add', '.');
  git('-c', 'user.name=Tutor Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false',
    '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'fixture');
  const sha = git('rev-parse', 'HEAD');
  writeFileSync(join(dir, 'screen.png'), pngFixture);
  writeFileSync(join(dir, 'tests.json'), JSON.stringify([{ file: 'shared/src/x.test.ts', name: 'ok', status: 'passed' }]));
  const report = { ...good(), level: 'Large', sha, base: sha, journeys: [exampleJourney] };
  const env = { ...process.env, TUTOR_HEAD: sha, TUTOR_BASE_SHA: sha };
  const runCli = (...args: string[]) => spawnSync(TSX, [CLI, ...args], { cwd: dir, env, encoding: 'utf8' });
  return { sha, report, runCli: (...extra: string[]) => runCli(latest, ...extra), runRaw: runCli };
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

const smallReport = (sha: string) => {
  const steps = VERIFY_STEPS.map((s) => ({
    ...s, status: s.name === 'e2e' || s.name === 'mutate' ? 'skip' as const : 'pass' as const, durationMs: 1, output: '',
  }));
  return { ...buildReport({ sha, dirty: false, startedAt: '2026-12-24T00:00:00.000Z', steps, level: 'Small', base: sha, journeys: [] }, ['e2e', 'mutate']) };
};

const checkBadTestsCli = (badRow: object, failedRow: object) => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-hosted-tests-'));
  try {
    const latest = join(dir, 'latest');
    const { report, runCli } = hostedFixture(dir, latest);
    writeFileSync(latest, `${dir}\n`);
    writeFileSync(join(dir, 'report.json'), JSON.stringify(report));
    for (const bad of ['[]', '{}', JSON.stringify([badRow]), JSON.stringify([failedRow])]) {
      writeFileSync(join(dir, 'tests.json'), bad);
      expect(runCli().status, bad).toBe(1);
    }
    rmSync(join(dir, 'tests.json'));
    expect(runCli().status).toBe(1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
};

it('treats missing, empty, invalid or failing tests.json as hosted report problems without duplicating failed tests', { meta: { guards: ['R420.30'] }, timeout: 60_000 }, () => {
  const badRow = { file: 'a.test.ts', name: 't', status: 'bogus' };
  const failedRow = { file: 'a.test.ts', name: 'boom', status: 'failed' };
  expect(hostedTestsProblems([{ file: 'a.test.ts', name: 'ok', status: 'passed' }])).toEqual([]);
  expect(hostedTestsProblems(undefined)).toEqual(['missing tests.json']);
  expect(hostedTestsProblems({})).toEqual(['tests.json is not an array']);
  expect(hostedTestsProblems([])).toEqual(['tests.json is empty']);
  expect(hostedTestsProblems([badRow]).join('\n')).toMatch(/tests\.json\[0\]\.status/);
  const failedProblems = hostedTestsProblems([failedRow]);
  expect(failedProblems).toHaveLength(1);
  expect(renderHostedSummary({ report: undefined, tests: [failedRow], problems: failedProblems }).trim().split('\n'))
    .toEqual(['- failed test: a.test.ts :: boom']);
  checkBadTestsCli(badRow, failedRow);
});

it('rejects a Small report and unknown flags with --full while accepting a valid Large report', { timeout: 60_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-hosted-full-'));
  try {
    const latest = join(dir, 'latest');
    const { sha, report, runRaw } = hostedFixture(dir, latest, true);
    writeFileSync(latest, `${dir}\n`);
    writeFileSync(join(dir, 'report.json'), JSON.stringify(smallReport(sha)));
    expect(runRaw(latest).status).toBe(0);
    const smallFull = runRaw('--full', latest);
    expect(smallFull.status).toBe(1);
    expect(smallFull.stderr).toContain('report level Small does not meet Large, the full run was requested');
    expect(runRaw(latest, '--full').status).toBe(1);
    writeFileSync(join(dir, 'report.json'), JSON.stringify(report));
    expect(runRaw('--full', latest).status).toBe(0);
    expect(runRaw(latest, '--full').status).toBe(0);
    expect([1, 2]).toContain(runRaw('--unknown', latest).status);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
