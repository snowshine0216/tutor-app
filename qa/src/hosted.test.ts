import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { expect, it } from 'vitest';
import { hostedProblems, REQUIRED_JOBS, type HostedRun } from './hosted';

const good: HostedRun = {
  path: '.github/workflows/verify.yml', head_sha: 'candidate', event: 'pull_request',
  status: 'completed', conclusion: 'success', pull_requests: [{ number: 9 }],
  jobs: ['verify-tutor', 'grade-tutor', 'approve-tutor'].map(name => ({ name, conclusion: 'success' })),
};

it('rejects missing, skipped, neutral, stale, duplicate and wrong-source hosted checks', { meta: { guards: ['R109.1'] } }, () => {
  const check = (run?: HostedRun) => hostedProblems(run, 'candidate', 9);
  expect(check(good)).toEqual([]);
  expect(check()).not.toEqual([]);
  for (const change of [
    { path: '.github/workflows/other.yml' }, { head_sha: 'old' }, { event: 'push' },
    { pull_requests: [{ number: 8 }] }, { status: 'queued' }, { conclusion: 'failure' },
    { jobs: [] }, { jobs: good.jobs.slice(1) }, { jobs: [...good.jobs, good.jobs[0]] },
    ...['skipped', 'neutral', 'failure', null].map(conclusion => ({
      jobs: good.jobs.map((job, i) => i === 1 ? { ...job, conclusion } : job),
    })),
  ]) expect(check({ ...good, ...change }), JSON.stringify(change)).not.toEqual([]);
});

it('publishes the exact required names with owner approval after both independent jobs', () => {
  const workflow = parse(readFileSync(new URL('../../.github/workflows/verify.yml', import.meta.url), 'utf8'));
  expect(workflow.permissions).toEqual({ contents: 'read' });
  expect(Object.values<{ name: string }>(workflow.jobs).map(j => j.name)).toEqual(REQUIRED_JOBS);
  expect(workflow.jobs.approve.needs).toEqual(['verify', 'grade']);
  expect(workflow.jobs.approve.environment).toBe('tutor-approval');
  for (const id of ['verify', 'grade']) {
    expect(workflow.jobs[id].steps[0].with.ref).toBe('${{ github.event.pull_request.head.sha }}');
    expect(workflow.jobs[id].steps[0].with['persist-credentials']).toBe(false);
  }
});

// T114: at 30 minutes the job was cancelled in the mutation step, before the build and the browser tests ran.
it('gives the full verify an hour on the hosted runner, and the grade check ten minutes', () => {
  const { verify, grade } = parse(readFileSync(new URL('../../.github/workflows/verify.yml', import.meta.url), 'utf8')).jobs;
  expect([verify['timeout-minutes'], grade['timeout-minutes']]).toEqual([60, 10]);
});
