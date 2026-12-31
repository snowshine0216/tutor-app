import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readRepoFiles } from './checks/repo-files';
import { hostedEvidenceProblems } from './hosted-report';
import { baseSteps, writeSupportArtifacts } from './hosted-report-fixture';
import { exampleJourney, exampleProof, pngFixture } from './grade-fixture';
import { isVerifyFile, missingTestFileProblems } from './missing-tests';
import { buildReport } from './report';

const CLI = fileURLToPath(new URL('./hosted-report-cli.ts', import.meta.url));
const TSX = fileURLToPath(new URL('../../node_modules/.bin/tsx', import.meta.url));

const yamlFor = (task: string, evidence: readonly string[], id = 'PROOF') =>
  `task: ${task}\nacs:\n  - id: ${id}\n    text: Check cited tests\n    kind: unit\n    evidence:\n${evidence.map((e) => `      - "${e}"`).join('\n')}\n`;

const commitAll = (dir: string, message: string): string => {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  git('add', '.');
  git('-c', 'user.name=Tutor Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false',
    '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', message);
  return git('rev-parse', 'HEAD');
};

const setupGit = (dir: string, evidenceText: string) => {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  mkdirSync(join(dir, 'qa', 'evidence'), { recursive: true });
  writeFileSync(join(dir, 'qa/feature-map.yaml'), exampleProof('unused').get('qa/feature-map.yaml')!);
  writeFileSync(join(dir, 'qa/blast-policy.json'), execFileSync('cat', [fileURLToPath(new URL('../blast-policy.json', import.meta.url))], { encoding: 'utf8' }));
  const base = commitAll(dir, 'base');
  writeFileSync(join(dir, 'qa/evidence/T99.yaml'), evidenceText);
  const head = commitAll(dir, 'candidate');
  return { base, head };
};

const writeRun = (dir: string, sha: string, base: string, tests: readonly object[]) => {
  const report = buildReport({
    sha, base, level: 'Medium', dirty: false, startedAt: '2026-12-24T00:00:00.000Z',
    steps: baseSteps(), journeys: [{ ...exampleJourney, durationMs: 1 }],
  }, ['mutate']);
  writeFileSync(join(dir, 'screen.png'), pngFixture);
  writeFileSync(join(dir, 'tests.json'), JSON.stringify(tests));
  writeSupportArtifacts(dir);
  writeFileSync(join(dir, 'report.json'), JSON.stringify(report));
  writeFileSync(join(dir, 'latest'), `${dir}\n`);
  return { sha, startedAt: report.startedAt };
};

const runHostedCli = async (dir: string, base: string, head: string, startedAt: string) => {
  const { writeReceipt } = await import('./check-run-files');
  writeReceipt(dir, { sha: head, dirty: false, startedAt });
  const env = { ...process.env, TUTOR_BASE_SHA: base, TUTOR_HEAD: head };
  return spawnSync(TSX, [CLI, join(dir, 'latest')], { cwd: dir, env, encoding: 'utf8' });
};

const checkVerifyFilesOnDisk = () => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-repo-files-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    for (const f of ['a.test.tsx', 'b.test.mts', 'c.test.js']) writeFileSync(join(dir, f), '');
    expect(readRepoFiles(dir, isVerifyFile).map((f) => f.path).sort()).toEqual(['a.test.tsx', 'b.test.mts', 'c.test.js']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
};

describe('missing test file results', () => {
  it('reports renamed spec and missing ts, tsx, mts, js test files while ignoring journeys', { meta: { guards: ['R422.15'] } }, () => {
    const files = [
      'qa/src/guards/prove.spec.ts', 'qa/src/a.test.ts', 'web/src/b.test.tsx',
      'shared/src/c.test.mts', 'qa/src/d.test.js', 'qa/e2e/journeys/j1-check.spec.ts',
      'qa/src/ok.test.ts', 'qa/src/plain.ts',
    ];
    const rows = [{ file: 'qa/src/ok.test.ts', name: 'passes', status: 'passed' }];
    expect(missingTestFileProblems(files, rows)).toEqual([
      'test file has no result: qa/src/a.test.ts',
      'test file has no result: qa/src/d.test.js',
      'test file has no result: qa/src/guards/prove.spec.ts',
      'test file has no result: shared/src/c.test.mts',
      'test file has no result: web/src/b.test.tsx',
    ]);
    checkVerifyFilesOnDisk();
  });
});

const checkCliCase = async (committed: string, working: string, expectedStatus: number, stderrMatch?: string) => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-cited-cli-'));
  try {
    const { base, head } = setupGit(dir, committed);
    writeFileSync(join(dir, 'qa/evidence/T99.yaml'), working);
    const run = writeRun(dir, head, base, [{ file: 'qa/src/x.test.ts', name: 'ok', status: 'passed' }]);
    const res = await runHostedCli(dir, base, head, run.startedAt);
    expect(res.status).toBe(expectedStatus);
    if (stderrMatch) expect(res.stderr).toContain(stderrMatch);
  } finally { rmSync(dir, { recursive: true, force: true }); }
};

describe('hosted cited evidence checks', () => {
  it('judges cited tests for missing rows, failures, old titles, and it.each patterns', { meta: { guards: ['R422.16'] } }, () => {
    const rows = [
      { file: 'qa/src/x.test.ts', name: 'current title', status: 'passed' },
      { file: 'qa/src/x.test.ts', name: 'fails hard', status: 'failed' },
      { file: 'qa/src/x.test.ts', name: 'refuses alpha', status: 'passed' },
      { file: 'qa/src/x.test.ts', name: 'refuses beta', status: 'passed' },
      { file: 'qa/src/y.test.ts', name: 'checks one', status: 'passed' },
      { file: 'qa/src/y.test.ts', name: 'checks two', status: 'failed' },
    ];
    expect(hostedEvidenceProblems([], rows)).toEqual([]);
    expect(hostedEvidenceProblems([{ path: 'qa/evidence/T1.yaml', text: yamlFor('T1', ['test: qa/src/x.test.ts :: current title', 'test: qa/src/x.test.ts :: refuses %s']) }], rows)).toEqual([]);
    expect(hostedEvidenceProblems([{ path: 'qa/evidence/T2.yaml', text: yamlFor('T2', ['test: qa/src/missing.test.ts :: ok']) }], rows)).toEqual(['qa/evidence/T2.yaml: PROOF: test "ok" did not run in qa/src/missing.test.ts']);
    expect(hostedEvidenceProblems([{ path: 'qa/evidence/T3.yaml', text: yamlFor('T3', ['test: qa/src/x.test.ts :: fails hard']) }], rows)).toEqual(['qa/evidence/T3.yaml: PROOF: test "fails hard" did not pass in this verify run']);
    expect(hostedEvidenceProblems([{ path: 'qa/evidence/T4.yaml', text: yamlFor('T4', ['test: qa/src/x.test.ts :: old title']) }], rows)).toEqual(['qa/evidence/T4.yaml: PROOF: test "old title" did not run in qa/src/x.test.ts']);
    expect(hostedEvidenceProblems([{ path: 'qa/evidence/T5.yaml', text: yamlFor('T5', ['test: qa/src/y.test.ts :: checks %s']) }], rows)).toEqual(['qa/evidence/T5.yaml: PROOF: test "checks %s" did not pass in this verify run']);
  });

  it('reports unreadable, invalid, or mismatched evidence files instead of passing', { meta: { guards: ['R422.17'] } }, () => {
    const rows = [{ file: 'qa/src/x.test.ts', name: 'ok', status: 'passed' }];
    const entries = [
      { path: 'qa/evidence/T1.yaml', text: undefined },
      { path: 'qa/evidence/T2.yaml', text: 'task: [unclosed' },
      { path: 'qa/evidence/T3.yaml', text: 'task: T3\nacs: []\n' },
      { path: 'qa/evidence/T4.yaml', text: yamlFor('T9', ['test: qa/src/x.test.ts :: ok']) },
    ];
    const problems = hostedEvidenceProblems(entries, rows);
    expect(problems).toHaveLength(4);
    expect(problems[0]).toContain('qa/evidence/T1.yaml');
    expect(problems[1]).toContain('qa/evidence/T2.yaml');
    expect(problems[2]).toContain('qa/evidence/T3.yaml');
    expect(problems[3]).toContain('task mismatch');
  });

  it('checks cited evidence from the candidate commit in the real CLI, not the working folder', { meta: { guards: ['R422.18'] }, timeout: 60_000 }, async () => {
    const okYaml = yamlFor('T99', ['test: qa/src/x.test.ts :: ok']);
    const badYaml = yamlFor('T99', ['test: qa/src/x.test.ts :: missing']);
    await checkCliCase(okYaml, 'task: [broken working copy', 0);
    await checkCliCase(badYaml, okYaml, 1, 'qa/evidence/T99.yaml: PROOF: test "missing" did not run in qa/src/x.test.ts');
  });
});
