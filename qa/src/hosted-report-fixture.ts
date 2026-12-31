// Test fixture helpers for hosted report verification tests.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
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

export const hostedFixture = (dir: string, latest: string, withPolicy = false) => {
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

export const smallReport = (sha: string) => {
  const steps = VERIFY_STEPS.map((s) => ({
    ...s, status: s.name === 'e2e' || s.name === 'mutate' ? 'skip' as const : 'pass' as const, durationMs: 1, output: '',
  }));
  return { ...buildReport({ sha, dirty: false, startedAt: '2026-12-24T00:00:00.000Z', steps, level: 'Small', base: sha, journeys: [] }, ['e2e', 'mutate']) };
};
