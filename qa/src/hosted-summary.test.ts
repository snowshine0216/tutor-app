import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { selectedReportProblems } from './blast/report-proof';
import { writeReceipt } from './check-run-files';
import { exampleJourney, exampleProof, pngFixture } from './grade-fixture';
import { writeSupportArtifacts } from './hosted-report-fixture';
import { renderHostedSummary } from './hosted-summary';
import { buildReport } from './report';
import { VERIFY_STEPS } from './steps';

const CLI = fileURLToPath(new URL('./hosted-report-cli.ts', import.meta.url));
const TSX = fileURLToPath(new URL('../../node_modules/.bin/tsx', import.meta.url));
const SHA = 'a'.repeat(40);

const makeProof = (sha = SHA) => ({
  input: {
    blast: { level: 'Large' as const, candidate: sha, base: sha, reasons: [], paths: [], journeys: [] },
    recipes: [{ id: 'J1', spec: 'qa/e2e/journeys/j1-read.spec.ts', routes: ['/read'],
      cases: ['J1 example'], steps: ['1 screen'], caseSteps: { 'J1 example': ['1 screen'] } }],
    mutations: [],
  },
  readArtifact: () => pngFixture,
});

const baseSteps = (fail?: string) => VERIFY_STEPS.map((s) => ({
  ...s, status: s.name === fail ? 'fail' as const : s.name === 'mutate' ? 'skip' as const : 'pass' as const,
  durationMs: 1, output: '',
}));

const seedRunDir = (dir: string) => {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  mkdirSync(join(dir, 'qa'));
  writeFileSync(join(dir, 'qa/feature-map.yaml'), exampleProof('unused').get('qa/feature-map.yaml')!);
  git('add', '.');
  git('-c', 'user.name=T', '-c', 'user.email=t@e.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'init');
  const sha = git('rev-parse', 'HEAD');
  const latest = join(dir, 'latest');
  const summaryFile = join(dir, 'summary.md');
  writeFileSync(latest, `${dir}\n`);
  writeFileSync(join(dir, 'screen.png'), pngFixture);
  writeFileSync(join(dir, 'tests.json'), JSON.stringify([{ file: 'shared/src/x.test.ts', name: 'boom', status: 'failed' }]));
  writeSupportArtifacts(dir);
  const report = { ...buildReport({ sha, dirty: false, startedAt: '2026-12-31T00:00:00Z', steps: baseSteps('test'), journeys: [{ ...exampleJourney, durationMs: 1 }] }), level: 'Large', base: sha };
  writeFileSync(join(dir, 'report.json'), JSON.stringify(report));
  writeReceipt(dir, { sha, dirty: false, startedAt: report.startedAt });
  return { sha, latest, summaryFile };
};

const seedMix = (dir: string, sha: string) => {
  const steps = VERIFY_STEPS.map((s) => ({
    ...s, status: s.name === 'test' || s.name === 'e2e' ? 'fail' as const : s.name === 'mutate' ? 'skip' as const : 'pass' as const,
    durationMs: 1, output: '',
  }));
  const failedJourneys = Array.from({ length: 25 }, (_, i) => ({ ...exampleJourney, title: `J fail ${i}`, status: 'failed', durationMs: 1 }));
  const flakyJourneys = Array.from({ length: 22 }, (_, i) => ({ ...exampleJourney, title: `J flaky ${i}`, status: 'passed', flaky: true, firstError: `boom ${i}`, durationMs: 1 }));
  const report = { ...buildReport({ sha, dirty: false, startedAt: '2026-12-31T00:00:00Z', steps, journeys: [...failedJourneys, ...flakyJourneys] }), level: 'Large', base: sha };
  writeFileSync(join(dir, 'report.json'), JSON.stringify(report));
  writeReceipt(dir, { sha, dirty: false, startedAt: report.startedAt });
  const problems = ['failed step "test"', 'failed step "e2e"', ...failedJourneys.map((j) => `failed journey "${j.title}" (failed)`)];
  return { report, problems };
};

const checkMixLines = (lines: string[]) => {
  expect(lines.filter((l) => l.startsWith('- failed '))).toHaveLength(20);
  expect(lines).toContain('- and 8 more');
  expect(lines.filter((l) => l.startsWith('- flaky journey:'))).toHaveLength(20);
  expect(lines).toContain('- and 2 more');
  expect(lines.filter((l) => l.includes('hosted report:'))).toHaveLength(0);
};

describe('SAY: hosted summary and exact report-proof errors', () => {
  it('names failed steps, tests (file and title), and journeys in the first lines', { meta: { guards: ['R420.9'] } }, () => {
    const report = buildReport({
      sha: SHA, dirty: false, startedAt: '2026-12-31T00:00:00Z', level: 'Large', base: SHA,
      steps: baseSteps('test'),
      journeys: [{ ...exampleJourney, title: 'J26 diary double tap', status: 'failed', durationMs: 1 }],
    });
    const tests = [
      { file: 'backend/src/a.test.ts', name: 'checks sum', status: 'failed' },
      { file: 'backend/src/b.test.ts', name: 'passes', status: 'passed' },
    ];
    const summary = renderHostedSummary({ report, tests, problems: ['failed step "test"'] });
    const firstLines = summary.split('\n').slice(0, 6).join('\n');
    expect(firstLines).toContain('test');
    expect(firstLines).toContain('backend/src/a.test.ts :: checks sum');
    expect(firstLines).toContain('J26 diary double tap');
    expect(firstLines).not.toContain('passes');
  });

  it('caps listed failures at 20 and reports "and n more"', { meta: { guards: ['R420.10'] } }, () => {
    const tests = Array.from({ length: 25 }, (_, i) => ({ file: `f${i}.test.ts`, name: `case ${i}`, status: 'failed' }));
    const summary = renderHostedSummary({ report: undefined, tests, problems: [] });
    expect(summary).toContain('f0.test.ts :: case 0');
    expect(summary).toContain('f19.test.ts :: case 19');
    expect(summary).not.toContain('f20.test.ts :: case 20');
    expect(summary).toContain('and 5 more');
  });

  it('names exact missing fields and failed steps instead of a vague invalid-report message', { meta: { guards: ['R420.11'] } }, () => {
    const proof = makeProof();
    const failedReport = { ...buildReport({
      sha: SHA, dirty: false, startedAt: '2026-12-31T00:00:00Z', steps: baseSteps('e2e'),
      journeys: [{ ...exampleJourney, title: 'J26 fail', status: 'failed', durationMs: 1 }],
    }), level: 'Large', base: SHA };
    const stepProblems = selectedReportProblems(failedReport, proof, true);
    expect(stepProblems.join('\n')).toContain('failed step "e2e"');
    expect(stepProblems.join('\n')).toContain('failed journey "J26 fail"');
    expect(stepProblems.join('\n')).not.toContain('missing or invalid verification level, commit, or report results');

    const badMeta = selectedReportProblems({ sha: '', dirty: true, failed: [], skipped: [], steps: [], journeys: [] }, proof, true);
    expect(badMeta.join('\n')).toContain('level');
    expect(badMeta.join('\n')).toContain('sha');
    expect(badMeta.join('\n')).toContain('dirty');
    expect(badMeta.join('\n')).not.toContain('missing or invalid verification level, commit, or report results');
  });

  it('writes the failure summary to GITHUB_STEP_SUMMARY and stderr and exits 1', { meta: { guards: ['R420.12'] }, timeout: 60_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-hosted-say-'));
    try {
      const { sha, latest, summaryFile } = seedRunDir(dir);
      const res = spawnSync(TSX, [CLI, latest], {
        cwd: dir, encoding: 'utf8',
        env: { ...process.env, TUTOR_HEAD: sha, TUTOR_BASE_SHA: sha, GITHUB_STEP_SUMMARY: summaryFile },
      });
      expect(res.status).toBe(1);
      expect(readFileSync(summaryFile, 'utf8').split('\n').slice(0, 5).join('\n')).toContain('shared/src/x.test.ts :: boom');
      expect(res.stderr).toContain('shared/src/x.test.ts :: boom');
      expect(res.stderr).toContain('- failed step: test');
      expect(res.stderr).not.toContain('hosted report: failed step');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('deduplicates repeated problems, caps failures plus remaining problems at 20, and keeps flaky journeys capped separately', { meta: { guards: ['R420.20'] }, timeout: 60_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-hosted-cap-'));
    try {
      const { sha, latest, summaryFile } = seedRunDir(dir);
      const { report, problems } = seedMix(dir, sha);
      checkMixLines(renderHostedSummary({ report, tests: [{ file: 'shared/src/x.test.ts', name: 'boom', status: 'failed' }], problems }).trim().split('\n'));
      const res = spawnSync(TSX, [CLI, latest], {
        cwd: dir, encoding: 'utf8',
        env: { ...process.env, TUTOR_HEAD: sha, TUTOR_BASE_SHA: sha, GITHUB_STEP_SUMMARY: summaryFile },
      });
      expect(res.status).toBe(1);
      checkMixLines(res.stderr.trim().split('\n'));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('keeps failed steps from report.json when tests.json is broken and names tests.json as one problem', { meta: { guards: ['R420.21'] }, timeout: 60_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-hosted-badtests-'));
    try {
      const { sha, latest, summaryFile } = seedRunDir(dir);
      writeFileSync(join(dir, 'tests.json'), '{broken json');
      writeReceipt(dir, { sha, dirty: false, startedAt: '2026-12-31T00:00:00Z' });
      const res = spawnSync(TSX, [CLI, latest], {
        cwd: dir, encoding: 'utf8',
        env: { ...process.env, TUTOR_HEAD: sha, TUTOR_BASE_SHA: sha, GITHUB_STEP_SUMMARY: summaryFile },
      });
      expect(res.status).toBe(1);
      expect(res.stderr).toContain('- failed step: test');
      expect(res.stderr).toContain('tests.json');
      expect(res.stderr.trim().split('\n')).toHaveLength(2);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('shares the 20-line cap across failures and remaining non-duplicate problems', { meta: { guards: ['R420.22'] } }, () => {
    const tests = Array.from({ length: 19 }, (_, i) => ({ file: `f${i}.test.ts`, name: `c${i}`, status: 'failed' }));
    const problems = ['extra problem 1', 'extra problem 2', 'extra problem 3'];
    const lines = renderHostedSummary({ report: undefined, tests, problems }).trim().split('\n');
    expect(lines).toHaveLength(21);
    expect(lines.at(-1)).toBe('- and 2 more');
    expect(lines).toContain('hosted report: extra problem 1');
    expect(lines).not.toContain('hosted report: extra problem 2');
  });

  it('deduplicates repeated problems by data rather than regex even with parentheses or quotes', { meta: { guards: ['R420.29'] } }, () => {
    const report = {
      steps: [{ name: 'step "a"', status: 'fail' }],
      journeys: [{ title: 'J (1)', status: 'failed (retry)' }],
    };
    const problems = ['failed step "step "a""', 'failed journey "J (1)" (failed (retry))', 'missing or invalid level: required'];
    const summary = renderHostedSummary({ report, problems });
    expect(summary.trim().split('\n')).toEqual([
      '- failed step: step "a"',
      '- failed journey: J (1) (failed (retry))',
      'hosted report: missing or invalid level: required',
    ]);
  });
});
