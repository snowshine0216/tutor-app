import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanRun, cli, type Overrides } from './check-cli-fixture';
import { cleanupTempDirs } from './check-repo-fixture';

// These tests spawn the CLI or git child processes; a loaded CI runner needs far more than the 5 s default.
vi.setConfig({ testTimeout: 60_000 });

afterEach(cleanupTempDirs);
const GOOD_ROW = { file: 'qa/src/x.test.ts', name: 't', status: 'passed' };

const strict = (over: Overrides) => {
  const { repo, args } = cleanRun(over);
  return cli('check-cli.ts', args, repo);
};
const incomplete = (over: Overrides, pattern: RegExp) => {
  const r = strict(over);
  expect([r.status, r.stdout]).toEqual([1, expect.stringMatching(pattern)]);
  expect(r.stdout).not.toMatch(/completed classes: .*(static|unit)/);
};
const noDirty = (r: Record<string, unknown>) => { const { dirty: _d, ...rest } = r; return rest; };

describe('checks:verify validates the structure of the native artifacts', () => {
  it('is INCOMPLETE when report.dirty is omitted from the report and the receipt', { meta: { guards: ['R171.1'] } }, () => {
    incomplete({ report: noDirty }, /INCOMPLETE[\s\S]*report\.dirty is missing or not the boolean false/);
  });

  it('is INCOMPLETE when corrections.json holds null or the wrong shape', { meta: { guards: ['R171.2'] } }, () => {
    for (const corrections of ['null', JSON.stringify({ rows: '1', problems: [] }), JSON.stringify({ rows: 1, problems: [3] })]) {
      incomplete({ corrections }, /INCOMPLETE[\s\S]*corrections\.json must be an object/);
    }
  });

  it('is INCOMPLETE when corrections.rows is not a nonnegative safe integer', { meta: { guards: ['R173.2'] } }, () => {
    for (const rows of [-1.5, -1, 2.5, '3', 1e300]) {
      incomplete({ corrections: JSON.stringify({ rows, problems: [] }) }, /INCOMPLETE[\s\S]*corrections\.json must be an object with a nonnegative integer rows/);
    }
  });

  it('is INCOMPLETE when a tests.json row lacks a name, a file or a status', { meta: { guards: ['R173.1'] } }, () => {
    incomplete({ tests: JSON.stringify([{ status: 'passed' }]) }, /INCOMPLETE[\s\S]*tests\.json\[0\]\.file[\s\S]*tests\.json\[0\]\.name/);
    incomplete({ tests: JSON.stringify([GOOD_ROW, { file: 'a.test.ts', status: 'passed' }]) }, /tests\.json\[1\]\.name is missing or not a non-empty string/);
    incomplete({ tests: JSON.stringify([{ name: 't', status: 'passed' }]) }, /tests\.json\[0\]\.file is missing or not a non-empty string/);
    incomplete({ tests: JSON.stringify([{ file: 'a.test.ts', name: 't' }]) }, /tests\.json\[0\]\.status is not one of/);
    incomplete({ tests: JSON.stringify([{ file: '', name: 't', status: 'passed' }]) }, /tests\.json\[0\]\.file/);
  });

  it('is INCOMPLETE when tests.json is not an array', () => {
    for (const tests of ['{}', 'null', '"passed"']) incomplete({ tests }, /INCOMPLETE[\s\S]*tests\.json is not an array/);
  });

  it('is INCOMPLETE when a report field, step or journey has the wrong type', { meta: { guards: ['R171.3'] } }, () => {
    const r = strict({ report: (rep) => ({ ...rep, ok: 'true', steps: 'all' }) });
    expect(r.status).toBe(1);
    expect(r.stdout).toMatch(/report\.ok is not a boolean/);
    expect(r.stdout).toMatch(/report\.steps is not an array/);
    incomplete({ report: (rep) => ({ ...rep, steps: [{ name: 'checks' }] }) }, /report\.steps\[0\]\.status is not one of/);
    incomplete({ report: (rep) => ({ ...rep, journeys: [{ status: 'passed' }] }) }, /report\.journeys\[0\]\.title is missing or not a non-empty string/);
  });

  it('is INCOMPLETE for blank names and titles and statuses outside the native vocabularies', () => {
    incomplete({ tests: JSON.stringify([{ ...GOOD_ROW, file: ' ' }]) }, /tests\.json\[0\]\.file is missing or not a non-empty string/);
    incomplete({ tests: JSON.stringify([{ ...GOOD_ROW, name: ' ' }]) }, /tests\.json\[0\]\.name is missing or not a non-empty string/);
    incomplete({ tests: JSON.stringify([{ ...GOOD_ROW, status: 'garbage' }]) }, /tests\.json\[0\]\.status is not one of/);
    incomplete({ report: (r) => ({ ...r, journeys: [{ title: '', status: 'passed' }] }) }, /report\.journeys\[0\]\.title is missing or not a non-empty string/);
    incomplete({ report: (r) => ({ ...r, journeys: [{ title: 'J1', status: 'garbage' }] }) }, /report\.journeys\[0\]\.status is not one of/);
  });

  it('is INCOMPLETE for malformed nested journey steps', () => {
    for (const steps of ['bad', [{ name: 1, path: null }]]) {
      incomplete({ report: (r) => ({ ...r, journeys: [{ title: 'J1', status: 'passed', steps }] }) }, /report\.journeys\[0\]\.steps/);
    }
  });

  it('is INCOMPLETE for contradictory native failures hidden behind an ok report', { meta: { guards: ['R174.3'] } }, () => {
    incomplete({ report: (r) => ({ ...r, steps: [...(r.steps as object[]), { name: 'x', status: 'fail' }] }) }, /native step "x" is fail/);
    incomplete({ report: (r) => ({ ...r, steps: [...(r.steps as object[]), { name: 'x', status: 'pass' }] }) }, /unexpected native step "x"/);
    incomplete({ report: (r) => ({ ...r, journeys: [{ title: 'J1', status: 'failed' }] }) }, /native journey "J1" is failed/);
    incomplete({ tests: JSON.stringify([GOOD_ROW, { ...GOOD_ROW, name: 'broke', status: 'failed' }]) }, /native test "broke" is failed/);
  });
});

describe('checks:verify validates the structure of the native artifacts', () => {
  describe('e2e/e2e.json is reconciled with report.journeys', () => {
    const playwright = (...rows: [string, string][]) => ({ suites: [{ title: 'j.spec.ts', specs: rows.map(([title, status]) => ({ title, tests: [{ results: [{ status, duration: 1, attachments: [] }] }] })) }] });
    const withJourneys = (...rows: [string, string][]) => (r: Record<string, unknown>) => ({ ...r, journeys: rows.map(([title, status]) => ({ title, status, steps: [] })) });
    const J1 = 'J1 check';

    it('is COMPLETE when every journey passed and e2e.json matches the report', () => {
      const { repo, args } = cleanRun({ report: withJourneys([J1, 'passed']), e2e: playwright([J1, 'passed']) });
      expect(cli('check-cli.ts', args, repo).status).toBe(0);
    });

    it('is INCOMPLETE when e2e.json marks a journey failed while report.json stays green', { meta: { guards: ['R176.1'] } }, () => {
      incomplete({ report: withJourneys([J1, 'passed']), e2e: playwright([J1, 'failed']) }, /INCOMPLETE[\s\S]*e2e\/e2e\.json journey "J1 check" is failed/);
    });

    it('is INCOMPLETE when titles or statuses differ from report.journeys', { meta: { guards: ['R176.2'] } }, () => {
      incomplete({ report: withJourneys([J1, 'passed']), e2e: playwright(['J2 other', 'passed']) }, /e2e\/e2e\.json journeys do not match report\.journeys/);
      incomplete({ report: withJourneys([J1, 'passed']), e2e: playwright([J1, 'passed'], ['J2 extra', 'passed']) }, /e2e\/e2e\.json journeys do not match report\.journeys/);
      incomplete({ report: withJourneys([J1, 'passed']) }, /e2e\/e2e\.json journeys do not match report\.journeys/);
    });

    it('is INCOMPLETE when e2e.json and report.journeys list the same journey twice', { meta: { guards: ['R423.9'] } }, () => {
      incomplete({ report: withJourneys([J1, 'passed'], [J1, 'passed']), e2e: playwright([J1, 'passed'], [J1, 'passed']) }, /duplicate.*J1 check/);
    });

    it('is INCOMPLETE when one project of a spec failed behind a passing project', { meta: { guards: ['R178.1'] } }, () => {
      const test = (projectName: string, status: string, results = [{ status }]) => ({ projectName, expectedStatus: 'passed', status: status === 'passed' ? 'expected' : 'unexpected', results });
      const spec = (...tests: object[]) => ({ suites: [{ title: 'j.spec.ts', specs: [{ title: J1, tests }] }] });
      const green = withJourneys([J1, 'passed']);
      const both = spec(test('desktop', 'passed'), test('mobile', 'passed'));
      const ok = cleanRun({ report: green, e2e: both });
      expect(cli('check-cli.ts', ok.args, ok.repo).status).toBe(0);
      incomplete({ report: green, e2e: spec(test('desktop', 'failed'), test('mobile', 'passed')) }, /INCOMPLETE[\s\S]*e2e\/e2e\.json journey "J1 check" project "desktop" is failed/);
      incomplete({ report: green, e2e: spec(test('desktop', 'passed'), test('mobile', 'timedOut')) }, /project "mobile" is timedOut/);
      incomplete({ report: green, e2e: spec(test('desktop', 'passed', [{ status: 'passed' }, { status: 'failed' }]), test('mobile', 'passed')) }, /project "desktop" is failed/);
      incomplete({ report: green, e2e: { suites: [{ title: 'a', suites: [{ title: 'b', specs: [{ title: J1, tests: [test('mobile', 'failed'), test('desktop', 'passed')] }] }] }] } }, /project "mobile" is failed/);
    });

    it('is INCOMPLETE when e2e.json is not a Playwright report', { meta: { guards: ['R176.3'] } }, () => {
      incomplete({ e2e: ['not', 'a', 'report'] }, /e2e\/e2e\.json is not a Playwright report/);
    });
  });
});

describe('checks:verify validates the structure of the native artifacts', () => {
  describe('report.json and corrections.json fields follow the producer', () => {
    const stepsOf = (r: Record<string, unknown>) => r.steps as Record<string, unknown>[];
    const withStep0 = (change: Record<string, unknown>) => (r: Record<string, unknown>) => ({ ...r, steps: stepsOf(r).map((s, i) => (i === 0 ? { ...s, ...change } : s)) });

    it('is INCOMPLETE when a step command is null, missing or blank', { meta: { guards: ['R180.1'] } }, () => {
      for (const command of [null, '', '  ', 7]) incomplete({ report: withStep0({ command }) }, /report\.steps\[0\]\.command is missing or not a non-empty string/);
      incomplete({ report: (r) => ({ ...r, steps: stepsOf(r).map(({ command: _c, ...rest }) => rest) }) }, /report\.steps\[0\]\.command/);
    });

    it('is INCOMPLETE when report.failed or report.skipped contradicts the step statuses', { meta: { guards: ['R180.2'] } }, () => {
      incomplete({ report: (r) => ({ ...r, failed: ['test'] }) }, /report\.failed lists "test" but that step did not fail/);
      incomplete({ report: (r) => ({ ...r, skipped: ['e2e'] }) }, /report\.skipped lists "e2e" but that step was not skipped/);
      incomplete({ report: (r) => { const { failed: _f, ...rest } = r; return rest; } }, /report\.failed is not an array of strings/);
      incomplete({ report: (r) => ({ ...r, skipped: [3] }) }, /report\.skipped is not an array of strings/);
      incomplete({ report: withStep0({ status: 'fail' }) }, /report\.failed does not list "checks"/);
    });

    const badCount = (field: string) => {
      for (const value of ['invalid', -1, 1.5, null, 1e300]) {
        incomplete({ corrections: JSON.stringify({ rows: 1, groups: 1, members: 1, problems: [], [field]: value }) }, field === 'rows' ? /corrections\.json must be an object/ : new RegExp(`corrections\\.${field} is not a nonnegative integer`));
      }
    };
    it('is INCOMPLETE when a corrections.json count is not a nonnegative safe integer: groups', { meta: { guards: ['R180.3'] } }, () => badCount('groups'));
    it('is INCOMPLETE when a corrections.json count is not a nonnegative safe integer: members', () => badCount('members'));
    it('is INCOMPLETE when a corrections.json count is not a nonnegative safe integer: rows', () => badCount('rows'));

    it('is INCOMPLETE when corrections.groups is missing', () => {
      incomplete({ corrections: JSON.stringify({ rows: 1, members: 1, problems: [] }) }, /corrections\.groups is not a nonnegative integer/);
    });

    it('is COMPLETE for a producer-shaped report with a skipped-free, failure-free run', () => {
      const { repo, args } = cleanRun();
      expect(cli('check-cli.ts', args, repo).status).toBe(0);
    });
  });
});
