// Criterion PROOF: a missing, skipped, duplicate or wrong-file result fails its own key; its neighbour passes.
import { describe, expect, it } from 'vitest';
import type { TestRow } from '../evidence';
import { CHECK_FILE, FILE, JOURNEY, guardsOf, meta, testSource } from './fixture';
import { prove } from './prove';

const each = `describe('d', () => { it.each([1, 2])('n %s', ${meta("'R1.1'", ", cases: ['d n 1', 'd n 2']")}, (n) => expect(n).toBe(n)); });`;
const guards = [...guardsOf(each), ...guardsOf(testSource('plain', "'R2.1'"))];
const row = (name: string, key: string, status = 'passed', file = FILE): TestRow => {
  const keys = [key];
  return { file, name, status, guards: keys };
};
const good = [row('d n 1', 'R1.1'), row('d n 2', 'R1.1'), row('plain', 'R2.1')];
const failed = (rows: readonly TestRow[]) => prove(guards, rows, []).outcomes.filter((o) => o.status === 'failed').map((o) => [o.key, ...o.problems]);

describe('PROOF: each key has exactly its declared cases', () => {
  it('passes the control', () => {
    expect(prove(guards, good, [])).toEqual({ problems: [], outcomes: [
      { key: 'R1.1', correction: 'R1', status: 'passed', problems: [] }, { key: 'R2.1', correction: 'R2', status: 'passed', problems: [] },
    ] });
  });
  it.each([
    ['missing', [good[0], good[2]], ['missing case "d n 2"']],
    ['without meta', [good[0], { file: FILE, name: 'd n 2', status: 'passed' }, good[2]], ['missing case "d n 2"']],
    ['skipped', [good[0], row('d n 2', 'R1.1', 'skipped'), good[2]], ['skipped case "d n 2"']],
    ['failed', [good[0], row('d n 2', 'R1.1', 'failed'), good[2]], ['failed case "d n 2"']],
    ['duplicate', [...good, good[1]], ['duplicate case "d n 2"']],
    ['extra', [...good, row('d n 3', 'R1.1')], [`extra case "d n 3" in ${FILE}`]],
    ['wrong file', [good[0], row('d n 2', 'R1.1', 'passed', 'qa/src/b.test.ts'), good[2]], ['missing case "d n 2"', 'extra case "d n 2" in qa/src/b.test.ts']],
  ])('%s fails its own key only', (_name, rows, problems) => {
    expect(failed(rows)).toEqual([['R1.1', ...problems]]);
  });
  it('reports a key the run carries and no source declares', () => {
    expect(prove(guards, [...good, row('x', 'R9.9')], []).problems).toEqual([`R9.9: the run reports this key in ${FILE} but no source declares it`]);
  });
  it('reports nothing for a run row that carries no key', () => {
    expect(prove(guards, [...good, { file: FILE, name: 'unguarded', status: 'passed' }], []).problems).toEqual([]);
  });
  it('an empty guard list is not proof', () => {
    expect(prove([], [], []).problems).toEqual(['no guards declared']);
  });
});

describe('PROOF: checks need their own execution', () => {
  const checks = guardsOf("const a = { id: 'C1', guards: ['R1.1'], run };\nconst b = { id: 'C2', guards: ['R2.1'], run };", CHECK_FILE);
  const statuses = (runs: { id: string; status: string }[]) => prove(checks, [], runs).outcomes.map((o) => [o.key, ...o.problems]);
  const one = { id: 'C1', status: 'passed' };
  it.each([
    ['passes', [one, { id: 'C2', status: 'passed' }], []],
    ['was not run', [one], ['check C2 has no recorded execution']],
    ['failed', [one, { id: 'C2', status: 'failed' }], ['check C2 failed']],
    ['ran twice', [one, { id: 'C2', status: 'passed' }, { id: 'C2', status: 'passed' }], ['check C2 has 2 recorded executions']],
  ])('C2 %s', (_name, runs, problems) => {
    expect(statuses(runs)).toEqual([['R1.1'], ['R2.1', ...problems]]);
  });
  it('a journey guard is not proven before journeys are bound', () => {
    const journey = guardsOf("test('J', { annotation: { type: 'guard', description: 'R7.1' } }, () => { expect(1).toBe(1); });", JOURNEY);
    expect(prove(journey, [], []).outcomes[0]).toMatchObject({ status: 'failed', problems: ['journey guards are not proven yet (spec D5, Order 3a)'] });
  });
});
