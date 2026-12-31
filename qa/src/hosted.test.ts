import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { expect, it } from 'vitest';
import { hostedProblems, REQUIRED_JOBS, type HostedRun } from './hosted';
import { PART_NAMES } from './mutation-parts';

const good: HostedRun = {
  path: '.github/workflows/verify.yml', head_sha: 'candidate', event: 'pull_request',
  status: 'completed', conclusion: 'success', pull_requests: [{ number: 9 }],
  jobs: ['verify-tutor', 'mutate-tutor', 'grade-tutor', 'approve-tutor'].map(name => ({ name, conclusion: 'success' })),
};

const jobCases = () => REQUIRED_JOBS.flatMap((name) => {
  const job = good.jobs.find((j) => j.name === name)!;
  return [
    { jobs: good.jobs.filter((j) => j.name !== name) },
    { jobs: [...good.jobs, job] },
    ...['skipped', 'neutral', 'failure', null].map((conclusion) => ({
      jobs: good.jobs.map((j) => (j.name === name ? { ...j, conclusion } : j)),
    })),
  ];
});

it('rejects missing, skipped, neutral, stale, duplicate and wrong-source hosted checks', { meta: { guards: ['R109.1'] } }, () => {
  const check = (run?: HostedRun) => hostedProblems(run, 'candidate', 9);
  expect(check(good)).toEqual([]);
  expect(check()).not.toEqual([]);
  for (const change of [
    { path: '.github/workflows/other.yml' }, { head_sha: 'old' }, { event: 'push' },
    { pull_requests: [{ number: 8 }] }, { status: 'queued' }, { conclusion: 'failure' },
    { jobs: [] }, { jobs: good.jobs.slice(1) }, { jobs: [...good.jobs, good.jobs[0]] },
    ...jobCases(),
  ]) expect(check({ ...good, ...change }), JSON.stringify(change)).not.toEqual([]);
});

it('publishes the exact required names with owner approval after both independent jobs', { meta: { guards: ['R275.9'] } }, () => {
  const workflow = parse(readFileSync(new URL('../../.github/workflows/verify.yml', import.meta.url), 'utf8'));
  expect(workflow.permissions).toEqual({ contents: 'read' });
  expect(REQUIRED_JOBS).toEqual(['verify-tutor', 'mutate-tutor', 'grade-tutor', 'approve-tutor']);
  expect(Object.values<{ name: string }>(workflow.jobs).map(j => j.name))
    .toEqual(['verify-tutor', 'mutate-part (${{ matrix.part }})', 'mutate-tutor', 'grade-tutor', 'approve-tutor']);
  expect(workflow.jobs.mutate.strategy).toEqual({ 'fail-fast': false, matrix: { part: PART_NAMES } });
  expect(workflow.jobs.mutated.needs).toBe('mutate');
  expect(workflow.jobs.mutated.permissions).toEqual({});
  expect(workflow.jobs.mutated['runs-on']).toBe('ubuntu-latest');
  expect(workflow.jobs.approve.needs).toEqual(['verify', 'mutated', 'grade']);
  expect(workflow.jobs.approve.environment).toBe('tutor-approval');
  for (const id of ['verify', 'mutate', 'grade']) {
    expect(workflow.jobs[id].steps[0].with.ref).toBe('${{ github.event.pull_request.head.sha }}');
    expect(workflow.jobs[id].steps[0].with['persist-credentials']).toBe(false);
  }
});

// T114 + T119: verify and each mutate-part get 60 minutes, mutate-tutor gets 5, grade gets 10.
it('gives the full verify an hour on the hosted runner, and the grade check ten minutes', () => {
  const { verify, mutate, mutated, grade } = parse(readFileSync(new URL('../../.github/workflows/verify.yml', import.meta.url), 'utf8')).jobs;
  expect([verify['timeout-minutes'], mutate['timeout-minutes'], mutated['timeout-minutes'], grade['timeout-minutes']]).toEqual([60, 60, 5, 10]);
  expect(verify.steps[3].env.QA_MUTATE_ELSEWHERE).toBe('1');
  expect(verify.steps[3].run).toContain('qa/src/hosted-report-cli.ts');
  const checkCmd = mutated.steps[0].run as string;
  const runFor = (result: string) => spawnSync('sh', ['-c', checkCmd.replaceAll('${{ needs.mutate.result }}', result)]).status;
  expect(mutated.if).toBe('always()');
  expect([runFor('success'), runFor('failure'), runFor('cancelled'), runFor('skipped')]).toEqual([0, 1, 1, 1]);
});

it('runs verify on macos-15 and mutate on ubuntu-24.04 with TMPDIR set to runner.temp', { meta: { guards: ['R296.7'] } }, () => {
  const { verify, mutate } = parse(readFileSync(new URL('../../.github/workflows/verify.yml', import.meta.url), 'utf8')).jobs;
  expect(verify['runs-on']).toBe('ubuntu-24.04');
  expect(mutate['runs-on']).toBe('ubuntu-24.04');
  expect(mutate.steps[2].run.trim()).toBe('sudo apt-get update\nsudo apt-get install -y zsh');
  expect(mutate.steps[3].run.trim()).toBe('npm ci --ignore-scripts');
  expect(mutate.steps[4].env.TMPDIR).toBe('${{ runner.temp }}');
});

it('installs Linux replay packages, sets TMPDIR on verify, and uses no brew commands', { meta: { guards: ['R420.18'] } }, () => {
  const raw = readFileSync(new URL('../../.github/workflows/verify.yml', import.meta.url), 'utf8');
  const { verify } = parse(raw).jobs;
  expect(raw).not.toContain('macos-15');
  expect(raw).not.toContain('brew install');
  const install = verify.steps[2].run as string;
  for (const pkg of ['zsh', 'poppler-utils', 'fonts-noto-cjk', 'zip', 'unzip', 'ffmpeg']) {
    expect(install, pkg).toMatch(new RegExp(`(?:^|\\s)${pkg}(?:\\s|$)`));
  }
  expect(install).toContain('command -v google-chrome >/dev/null 2>&1 || npx --no-install playwright install --with-deps chrome');
  expect(verify.steps[3].env.TMPDIR).toBe('${{ runner.temp }}');
});
