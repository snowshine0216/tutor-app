// The report bridge and each check's own recorded run (checks.json), and the per-key outcomes of corrections.json.
import { describe, expect, it, vi } from 'vitest';
import { cleanRun, cli, type Overrides } from './check-cli-fixture';

vi.setConfig({ testTimeout: 60_000 });

const verdict = (over: Overrides) => {
  const { repo, args } = cleanRun(over);
  return cli('check-cli.ts', args, repo);
};
const incomplete = (over: Overrides, problem: RegExp) => {
  const r = verdict(over);
  expect([r.status === 0, r.stdout]).toEqual([false, expect.stringMatching(problem)]);
};
const passed = { id: 'C5', status: 'passed' };
const corrections = (outcomes: unknown) => JSON.stringify({ rows: 1, groups: 1, members: 1, problems: [], outcomes });

describe('checks:verify reads each check\'s own execution', () => {
  it('is INCOMPLETE when a run records no check executions', { meta: { guards: ['R235.1'] } }, () => {
    incomplete({ checks: null }, /checks\.json is missing from the run/);
  });

  it('is INCOMPLETE when a check failed behind a passing checks step, or the file has the wrong shape', () => {
    incomplete({ checks: JSON.stringify([passed, { id: 'C9', status: 'failed' }]) }, /native check "C9" is failed/);
    incomplete({ checks: '[]' }, /checks\.json is not a non-empty array/);
    incomplete({ checks: JSON.stringify([{ id: 'C5', status: 'ok' }]) }, /checks\.json\[0\]\.status/);
  });

  it('is INCOMPLETE without per-key outcomes, or when a failed key is left out of the problems', () => {
    incomplete({ corrections: corrections(undefined) }, /corrections\.outcomes is not an array/);
    incomplete({ corrections: corrections([{ key: 'R1.1', status: 'failed', problems: ['missing case "t"'] }]) },
      /corrections\.outcomes fails R1\.1 but corrections\.problems is empty/);
  });
});
