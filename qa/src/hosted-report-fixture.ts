// Test fixture helpers for hosted report verification tests.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeReceipt } from './check-run-files';
import { exampleJourney, exampleProof, pngFixture } from './grade-fixture';
import { buildReport, type Step } from './report';
import { VERIFY_STEPS } from './steps';

export const SHA = 'a'.repeat(40);
const CLI = fileURLToPath(new URL('./hosted-report-cli.ts', import.meta.url));
const TSX = fileURLToPath(new URL('../../node_modules/.bin/tsx', import.meta.url));

export const baseSteps = (): Step[] => VERIFY_STEPS.map((s) => ({
  ...s, status: s.name === 'mutate' ? 'skip' : 'pass', durationMs: 1, output: '',
}));
export const good = () => buildReport({ sha: SHA, dirty: false, startedAt: '2026-12-24T00:00:00.000Z', steps: baseSteps() });

export const withSteps = (steps: Step[], over: Partial<ReturnType<typeof good>> = {}) => ({
  ...buildReport({ sha: SHA, dirty: false, startedAt: '2026-12-24T00:00:00.000Z', steps }),
  ...over,
});

export const writeSupportArtifacts = (dir: string): void => {
  writeFileSync(join(dir, 'corrections.json'), JSON.stringify({ rows: 1, groups: 1, members: 1, outcomes: [], problems: [] }));
  writeFileSync(join(dir, 'checks.json'), JSON.stringify([{ id: 'C1', status: 'passed' }]));
};

const initFixtureGit = (dir: string, withPolicy: boolean): string => {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  mkdirSync(join(dir, 'qa'));
  writeFileSync(join(dir, 'qa/feature-map.yaml'), exampleProof('unused').get('qa/feature-map.yaml')!);
  if (withPolicy) writeFileSync(join(dir, 'qa/blast-policy.json'), readFileSync(new URL('../blast-policy.json', import.meta.url), 'utf8'));
  git('add', '.');
  git('-c', 'user.name=Tutor Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false',
    '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'fixture');
  return git('rev-parse', 'HEAD');
};

const fixtureWriters = (dir: string, sha: string, startedAt: string) => {
  const sign = (over: { sha?: string; dirty?: boolean; startedAt?: string } = {}) =>
    writeReceipt(dir, { sha: over.sha ?? sha, dirty: over.dirty ?? false, startedAt: over.startedAt ?? startedAt });
  const writeReport = (value: Record<string, unknown>) => {
    writeFileSync(join(dir, 'report.json'), JSON.stringify(value));
    sign({
      sha: typeof value.sha === 'string' ? value.sha : sha,
      dirty: typeof value.dirty === 'boolean' ? value.dirty : false,
      startedAt: typeof value.startedAt === 'string' ? value.startedAt : startedAt,
    });
  };
  return { sign, writeReport };
};

export const hostedFixture = (dir: string, latest: string, withPolicy = false) => {
  const sha = initFixtureGit(dir, withPolicy);
  writeFileSync(join(dir, 'screen.png'), pngFixture);
  writeFileSync(join(dir, 'tests.json'), JSON.stringify([{ file: 'shared/src/x.test.ts', name: 'ok', status: 'passed' }]));
  writeSupportArtifacts(dir);
  const report = { ...good(), level: 'Large', sha, base: sha, journeys: [exampleJourney] };
  const writers = fixtureWriters(dir, sha, report.startedAt);
  const env = { ...process.env, TUTOR_HEAD: sha, TUTOR_BASE_SHA: sha };
  const runCli = (...args: string[]) => spawnSync(TSX, [CLI, ...args], { cwd: dir, env, encoding: 'utf8' });
  return { sha, report, ...writers, runCli: (...extra: string[]) => runCli(latest, ...extra), runRaw: runCli };
};

export const smallReport = (sha: string) => {
  const steps = VERIFY_STEPS.map((s) => ({
    ...s, status: s.name === 'e2e' || s.name === 'mutate' ? 'skip' as const : 'pass' as const, durationMs: 1, output: '',
  }));
  return { ...buildReport({ sha, dirty: false, startedAt: '2026-12-24T00:00:00.000Z', steps, level: 'Small', base: sha, journeys: [] }, ['e2e', 'mutate']) };
};
