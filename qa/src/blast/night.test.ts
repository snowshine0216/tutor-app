import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parse } from 'yaml';
import { nightlyPlan, failureSummary, mainCommits } from './night';
import { selectedMutations, parcel, commandsFor } from './mutations';

const sha = (digit: string) => digit.repeat(40);
const merged = { sha: sha('a'), parents: [sha('1'), sha('2')], subject: 'Merge pull request #50 from fixture' };
const squash = { sha: sha('b'), parents: [sha('a')], subject: 'Fix tutorial route (#51)' };

it('runs nightly only for new merges and lists every merge since the last success on failure', { meta: { guards: ['R362.14'] } }, () => {
  expect(nightlyPlan([])).toEqual({ run: false, merges: [], direct: [] });
  expect(nightlyPlan([merged, squash])).toEqual({ run: true, merges: [merged, squash], direct: [] });
  const failed = failureSummary(nightlyPlan([merged, squash]));
  expect(failed).toContain('Merge pull request #50');
  expect(failed).toContain('Fix tutorial route (#51)');
  expect(() => nightlyPlan([{ ...squash, subject: 'unexpected direct commit' }])).toThrow(/merge/);
});

it('names a direct commit beside the merges when a nightly run fails', { meta: { guards: ['R362.53'] } }, () => {
  const direct = { sha: sha('c'), parents: [sha('b')], subject: 'pushed straight to main' };
  expect(failureSummary(nightlyPlan([merged, direct]))).toContain(`${direct.sha} pushed straight to main (direct commit`);
});

it('the scheduled workflow runs full after preflight and records success only after verification', { meta: { guards: ['R362.15'] } }, () => {
  const workflow = parse(readFileSync(new URL('../../../.github/workflows/verify-nightly.yml', import.meta.url), 'utf8'));
  const { preflight, verify, mutate, record } = workflow.jobs;
  expect(workflow.on.schedule).toHaveLength(1);
  expect(workflow.permissions).toEqual({ contents: 'read' });
  expect(verify.needs).toBe('preflight');
  expect(verify.if).toContain('preflight.outputs.run');
  expect(verify.steps.filter((s: { run?: string }) => s.run?.includes('npm run verify -- --full'))).toHaveLength(1);
  expect(mutate.needs).toBe('preflight');
  expect(mutate.if).toContain('preflight.outputs.run');
  expect(record.needs).toEqual(['preflight', 'verify', 'mutate']);
  expect(record.if).toContain('always()');
  expect(record.if).toContain('preflight.outputs.run');
  expect(record.steps.at(-1).if).toContain("needs.verify.result == 'success'");
  expect(record.steps.at(-1).if).toContain("needs.mutate.result == 'success'");
  expect(record.steps.some((s: { if?: string }) => s.if?.includes("!= 'success'"))).toBe(true);
});

it('uses the same mutation sets in local verification and every hosted matrix part', { meta: { guards: ['R362.16'] } }, () => {
  expect(selectedMutations('Small', ['shared/src/choice.test.ts'])).toEqual([]);
  expect(selectedMutations('Medium', ['backend/src/brain/worksheet-summary.ts'])).toEqual(['reading']);
  expect(selectedMutations('Medium', ['shared/src/choice.ts'])).toEqual(['shared']);
  expect(selectedMutations('Medium', ['backend/src/brain/parse.test.ts'])).toEqual(['backend']);
  expect(selectedMutations('Medium', ['docs/guide.md'])).toEqual([]);
  const all = selectedMutations('Large', []);
  expect(['rest', 'qa-1', 'qa-2', 'qa-3', 'qa-4'].flatMap(part => parcel(part, all))).toEqual(all);
  expect(parcel('rest', ['shared']).flatMap(commandsFor)).toEqual(['stryker run shared/stryker.config.json']);
});

it('reads exact first-parent log records and rejects an incidental PR number as a squash', { meta: { guards: ['R362.28'] } }, () => {
  const log = [merged, squash].map(m => [m.sha, m.parents.join(' '), m.subject].join('\0')).join('\n');
  expect(mainCommits(log)).toEqual([merged, squash]);
  expect(mainCommits('')).toEqual([]);
  expect(() => mainCommits(merged.sha)).toThrow(/unreadable first-parent history/);
  expect(() => nightlyPlan([{ ...squash, subject: 'Mention (#51) without merging' }])).toThrow(/merge/);
});

it('gives the nightly verify step its own timeout under the job timeout and reports merges on failure', { meta: { guards: ['R362.32'] } }, () => {
  const { verify, record } = parse(readFileSync(new URL('../../../.github/workflows/verify-nightly.yml', import.meta.url), 'utf8')).jobs;
  const job = verify;
  const verifyStep = job.steps.find((s: { run?: string }) => s.run?.includes('npm run verify -- --full'));
  const failure = record.steps.find((s: { run?: string }) => s.run?.includes('night-cli.ts failure'));
  expect(job['timeout-minutes']).toBe(180);
  expect(verifyStep['timeout-minutes']).toBe(150);
  expect(verifyStep['timeout-minutes']).toBeLessThan(job['timeout-minutes']);
  expect(record.if).toContain('always()');
  expect(record.if).toContain('preflight.outputs.run');
  expect(failure.if).toContain("needs.verify.result != 'success'");
  expect(failure.if).toContain("needs.mutate.result != 'success'");
  expect(failure.env.LAST_GOOD_SHA).toBe('${{ needs.preflight.outputs.last_good }}');
});

it('runs nightly verify and five mutation parts on Linux with full report checking', { meta: { guards: ['R420.19'] } }, () => {
  const raw = readFileSync(new URL('../../../.github/workflows/verify-nightly.yml', import.meta.url), 'utf8');
  const { preflight, verify, mutate, record } = parse(raw).jobs;
  expect(raw).not.toContain('macos-15');
  expect(raw).not.toContain('brew install');
  expect(verify['runs-on']).toBe('ubuntu-24.04');
  expect(mutate['runs-on']).toBe('ubuntu-24.04');
  expect(mutate.strategy).toEqual({ 'fail-fast': false, matrix: { part: ['rest', 'qa-1', 'qa-2', 'qa-3', 'qa-4'] } });
  const verifyStep = verify.steps.find((s: { run?: string }) => s.run?.includes('npm run verify -- --full'));
  expect(verifyStep.env.QA_MUTATE_ELSEWHERE).toBe('1');
  expect(verifyStep.env.TMPDIR).toBe('${{ runner.temp }}');
  expect(verifyStep.run).toContain('qa/src/hosted-report-cli.ts');
  const mutateStep = mutate.steps.find((s: { run?: string }) => s.run?.includes('mutate:part'));
  expect(mutateStep.run).toContain('npm run -s mutate:part -- ${{ matrix.part }}');
  for (const job of [preflight, verify, mutate, record]) {
    expect(job.steps[0].with['persist-credentials']).toBe(false);
  }
});

it('requires the nightly report checker to pass --full while PR verification does not', { meta: { guards: ['R420.31'] } }, () => {
  const nightly = parse(readFileSync(new URL('../../../.github/workflows/verify-nightly.yml', import.meta.url), 'utf8')).jobs.verify;
  const pr = parse(readFileSync(new URL('../../../.github/workflows/verify.yml', import.meta.url), 'utf8')).jobs.verify;
  const checkerLine = (job: { steps: { run?: string }[] }) =>
    job.steps.flatMap((s) => (s.run ?? '').split('\n')).find((l) => l.includes('qa/src/hosted-report-cli.ts')) ?? '';
  expect(checkerLine(nightly)).toMatch(/qa\/src\/hosted-report-cli\.ts\s+--full(?:\s|$)/);
  expect(checkerLine(pr)).not.toContain('--full');
});
