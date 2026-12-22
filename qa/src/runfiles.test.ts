import { describe, expect, it } from 'vitest';
import { dirtyOutsideEvidence, logText, testRows } from './runfiles';

describe('testRows: vitest JSON → one row per test, repo-relative', () => {
  it('keeps the file, full name and status of every test', () => {
    const json = { testResults: [{ name: '/repo/qa/src/a.test.ts', assertionResults: [{ fullName: 'judge passes', status: 'passed' }, { fullName: 'judge fails', status: 'failed' }] }] };
    expect(testRows(json, '/repo')).toEqual([
      { file: 'qa/src/a.test.ts', name: 'judge passes', status: 'passed' },
      { file: 'qa/src/a.test.ts', name: 'judge fails', status: 'failed' },
    ]);
  });
  it('a file that crashed before its tests ran yields no rows', () => {
    expect(testRows({ testResults: [{ name: '/repo/x.test.ts' }] }, '/repo')).toEqual([]);
  });
});

describe('logText: an evidence log names the commit, the command and its true exit code', () => {
  it('writes a header the gate can read, then the output', () => {
    const text = logText({ sha: 'abc1234', dirty: false, at: '2026-12-11T05:00:00Z', command: 'npm run verify', exit: 1, output: 'boom\n' });
    expect(text).toBe('commit: abc1234\ndirty: false\nat: 2026-12-11T05:00:00Z\ncommand: npm run verify\nexit: 1\n---\nboom\n');
  });
});

describe('dirtyOutsideEvidence: only earlier captures may be uncommitted', () => {
  it('ignores qa/evidence/ and reports anything else', () => {
    expect(dirtyOutsideEvidence('?? qa/evidence/logs/a.txt\n')).toEqual([]);
    expect(dirtyOutsideEvidence(' M qa/src/guard.ts\n?? qa/evidence/logs/a.txt\n')).toEqual(['qa/src/guard.ts']);
  });
});

describe('testRows: the guard keys vitest reports in meta (spec D1)', () => {
  it('keeps meta.guards and leaves other rows as before', () => {
    // Parsed from text, as verify reads it; a literal object here would read as a stray declaration to the extractor.
    const json = JSON.parse('{"testResults":[{"name":"/repo/a.test.ts","assertionResults":[{"fullName":"a","status":"passed","meta":{"guards":["R1.1"]}},{"fullName":"b","status":"passed","meta":{}}]}]}');
    const keys = ['R1.1'];
    expect(testRows(json, '/repo')).toStrictEqual([{ file: 'a.test.ts', name: 'a', status: 'passed', guards: keys }, { file: 'a.test.ts', name: 'b', status: 'passed' }]);
  });
});
