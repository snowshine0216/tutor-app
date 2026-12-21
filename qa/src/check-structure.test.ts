import { afterEach, describe, expect, it } from 'vitest';
import { cleanRun, cli, type Overrides } from './check-cli-fixture';
import { cleanupTempDirs } from './check-repo-fixture';

afterEach(cleanupTempDirs);
const GOOD_ROW = { file: 'qa/src/x.test.ts', name: 't', status: 'passed' };

describe('checks:verify validates the structure of the native artifacts', () => {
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

  it('is INCOMPLETE when report.dirty is omitted from the report and the receipt', () => {
    incomplete({ report: noDirty }, /INCOMPLETE[\s\S]*report\.dirty is missing or not the boolean false/);
  });

  it('is INCOMPLETE when corrections.json holds null or the wrong shape', () => {
    for (const corrections of ['null', JSON.stringify({ rows: '1', problems: [] }), JSON.stringify({ rows: 1, problems: [3] })]) {
      incomplete({ corrections }, /INCOMPLETE[\s\S]*corrections\.json must be an object/);
    }
  });

  it('is INCOMPLETE when corrections.rows is not a nonnegative safe integer', () => {
    for (const rows of [-1.5, -1, 2.5, '3', 1e300]) {
      incomplete({ corrections: JSON.stringify({ rows, problems: [] }) }, /INCOMPLETE[\s\S]*corrections\.json must be an object with a nonnegative integer rows/);
    }
  });

  it('is INCOMPLETE when a tests.json row lacks a name, a file or a status', () => {
    incomplete({ tests: JSON.stringify([{ status: 'passed' }]) }, /INCOMPLETE[\s\S]*tests\.json\[0\]\.file[\s\S]*tests\.json\[0\]\.name/);
    incomplete({ tests: JSON.stringify([GOOD_ROW, { file: 'a.test.ts', status: 'passed' }]) }, /tests\.json\[1\]\.name is missing or not a non-empty string/);
    incomplete({ tests: JSON.stringify([{ name: 't', status: 'passed' }]) }, /tests\.json\[0\]\.file is missing or not a non-empty string/);
    incomplete({ tests: JSON.stringify([{ file: 'a.test.ts', name: 't' }]) }, /tests\.json\[0\]\.status is missing or not a string/);
    incomplete({ tests: JSON.stringify([{ file: '', name: 't', status: 'passed' }]) }, /tests\.json\[0\]\.file/);
  });

  it('is INCOMPLETE when tests.json is not an array', () => {
    for (const tests of ['{}', 'null', '"passed"']) incomplete({ tests }, /INCOMPLETE[\s\S]*tests\.json is not an array/);
  });

  it('is INCOMPLETE when a report field, step or journey has the wrong type', () => {
    const r = strict({ report: (rep) => ({ ...rep, ok: 'true', steps: 'all' }) });
    expect(r.status).toBe(1);
    expect(r.stdout).toMatch(/report\.ok is not a boolean/);
    expect(r.stdout).toMatch(/report\.steps is not an array/);
    incomplete({ report: (rep) => ({ ...rep, steps: [{ name: 'checks' }] }) }, /report\.steps\[0\]\.status is missing or not a string/);
    incomplete({ report: (rep) => ({ ...rep, journeys: [{ status: 'passed' }] }) }, /report\.journeys\[0\]\.title is missing or not a string/);
  });
});
