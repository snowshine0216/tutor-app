// PROOF for grade preparation, on proveForGrade itself.
import { describe, expect, it } from 'vitest';
import { FILE, testSource } from './fixture';
import { proveForGrade } from './grade-proof';

const source = (path: string, key: string) => ({ path, text: testSource(key, `'${key}'`) });
const files = [source(FILE, 'R2.1'), source('qa/src/b.test.ts', 'R1.1')];
const rows = files.map((f, i) => ({ file: f.path, name: ['R2.1', 'R1.1'][i], status: 'passed', guards: [['R2.1', 'R1.1'][i]] }));
const bytes = (value: unknown) => Buffer.from(JSON.stringify(value));
const checks = bytes([{ id: 'C5', status: 'passed' }]);
const recorded = (keys: string[]) => bytes({ rows: 2, groups: 2, members: 2, problems: [], outcomes: keys.map((key) => ({ key, status: 'passed' })) });
const prove = (candidate = files, outcomes = ['R2.1', 'R1.1'], executions = checks) =>
  proveForGrade({ candidate, base: files }, rows, executions, recorded(outcomes));

describe('the guard proof of a grade request', () => {
  it('gives one digest whatever order the files and the recorded outcomes are in', () => {
    expect(prove()).toMatch(/^[a-f0-9]{64}$/);
    expect(prove(files, ['R1.1', 'R2.1'])).toBe(prove());
    expect(prove([...files].reverse(), ['R1.1', 'R2.1'])).toBe(prove());
  });

  it('refuses a run with no check records and a summary that names other keys', () => {
    expect(() => prove(files, undefined, bytes([]))).toThrow();
    expect(() => prove(files, ['R2.1', 'R9.1'])).toThrow(/mismatch/);
  });

  it('names every failed key', () => {
    expect(() => proveForGrade({ candidate: files, base: files }, [], checks, recorded([]))).toThrow(/R2\.1 .*missing case.*; R1\.1 /);
  });
});
