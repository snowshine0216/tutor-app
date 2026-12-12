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
