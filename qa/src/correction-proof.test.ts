// The proof behind corrections.json: each declared key against the native rows and the recorded check runs.
// Declarations live in strings, so this file declares only its own.
import { expect, it } from 'vitest';
import { extract } from './guards/extract';
import { correctionsReport } from './guards/report';

const file = 'shared/src/example.test.ts';
// Named, so these rows are not read as declarations.
const [keys, unknown] = [['R1.1'], ['R9.1']];
const first = { file, name: 'preserves first', status: 'passed', guards: keys };
const last = { ...first, name: 'preserves last' };
const declared = (cases: string, key = 'R1.1') =>
  `it.each(rows)('preserves %s', { meta: { guards: ['${key}'], cases: [${cases}] } }, (x) => { expect(x).toBe(x); });`;
const source = declared("'preserves first', 'preserves last'");
const report = (tests = [first, last], text = source) => correctionsReport(extract([{ path: file, text }]), tests, []);
const proof = (tests = [first, last], text = source) => report(tests, text).problems;

it('matches exact named cases in any order, including parameterized members', () => {
  expect(proof([last, first])).toEqual([]);
  expect(report()).toMatchObject({ rows: 1, groups: 1, members: 2, outcomes: [{ key: 'R1.1', status: 'passed' }] });
  expect(proof([first])).toEqual([expect.stringContaining('missing')]);
  expect(proof([{ ...first, file: 'other' }, last])).toHaveLength(2);
});
it('requires each member to pass once even when the source still has the title', { meta: { guards: ['R95.1'] } }, () => {
  for (const status of ['skipped', 'pending', 'failed', 'unknown']) {
    expect(proof([first, { ...last, status }]).join()).toContain(status);
  }
  expect(proof([first, first, last]).join()).toContain('duplicate');
});
it('rejects empty cases, repeated cases, duplicate keys, undeclared keys and a tree with no guards', () => {
  for (const text of [declared(''), declared("'preserves first', 'preserves first'"), `${source}\n${source}`, '']) {
    expect(proof(undefined, text).length).toBeGreaterThan(0);
  }
  expect(proof([first, last, { ...first, guards: unknown }]).join()).toContain('no source declares it');
});
it('requires each check key to have its own recorded pass', () => {
  const text = "export const c = { id: 'C4', guards: ['R2.1'], run: files => files.filter(f => f.problem) };";
  const run = (checks: { id: string; status: string }[]) =>
    correctionsReport(extract([{ path: 'qa/src/checks/c.ts', text }]), [], checks).problems.join();
  expect(run([{ id: 'C4', status: 'passed' }])).toBe('');
  expect(run([{ id: 'C6', status: 'passed' }])).toContain('no recorded execution');
  expect(run([{ id: 'C4', status: 'failed' }])).toContain('failed');
});
it('reports each extraction problem with its file, line and key', () => {
  expect(proof(undefined, declared(''))).toContain(`${file}:1: R1.1: cases is empty`);
  expect(proof([], "const c = { id: 'C9', guards: keys, meta: { guards: 1 } };")).toContain(`${file}:1: guard: guard metadata on something that is not a recognized test or check`);
});
