import { expect, it } from 'vitest';
import { assessCorrections } from './correction-proof';

const file = 'shared/src/example.test.ts';
const ref = 'test: ' + file + ' :: preserves %s';
const row = { id: 'R1', level: 'test', line: 1, enforcers: [ref] };
const first = { file, name: 'preserves first', status: 'passed' };
const last = { ...first, name: 'preserves last' };
const binding = { id: 'R1', ref, names: [first.name, last.name] };
const proof = (tests = [first, last], bindings = [binding], rows = [row]) =>
  assessCorrections(rows, bindings, tests, ['C4']).problems;

it('matches exact named cases in any order, including parameterized members', () => {
  expect(proof([last, first])).toEqual([]);
  expect(proof([first])).toEqual([expect.stringContaining('missing')]);
  expect(proof([{ ...first, file: 'other' }, last])).toHaveLength(1);
});
it('requires each member to pass once even when the source still has the title', { meta: { guards: ['R95.1'] } }, () => {
  for (const status of ['skipped', 'pending', 'failed', 'unknown']) {
    expect(proof([first, { ...last, status }]).join()).toContain(status);
  }
  expect(proof([first, first, last]).join()).toContain('ambiguous');
});
it('rejects empty groups, duplicate bindings, missing or orphaned citations and duplicate rows', () => {
  for (const bindings of [[], [binding, binding], [{ ...binding, names: [] }],
    [{ ...binding, names: [first.name, first.name] }], [{ ...binding, id: 'R2' }]]) {
    expect(proof(undefined, bindings).length).toBeGreaterThan(0);
  }
  expect(proof(undefined, undefined, [row, row]).length).toBeGreaterThan(0);
  expect(proof([], [], []).length).toBeGreaterThan(0);
});
it('requires the check to have run and reports planned work as unproven', () => {
  const withRef = (r: string) => proof([], [], [{ ...row, enforcers: [r] }]);
  expect(withRef('C4')).toEqual([]);
  expect(withRef('C6')).toHaveLength(1);
  expect(withRef('planned: T59').join()).toContain('planned');
});
