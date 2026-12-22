import { describe, expect, it } from 'vitest';
import { judgeObligations } from './compare';
import { extract } from './extract';
import { legacyObligations } from './legacy';
import { migrate } from './migrate';
import { A, BINDINGS, binding, FILES, input, LEDGER, ledgerText, ref } from './migrate-fixture';
import type { Guard } from './types';

const BASE = [
  { path: 'docs/qa/corrections.md', text: LEDGER.replaceAll('R3', 'R111') },
  { path: 'qa/correction-cases.json', text: JSON.stringify(BINDINGS.map((b) => ({ ...b, id: b.id.replace('R3', 'R111') }))) },
  ...FILES,
];
const migrated = () => {
  const { changed } = migrate(input({
    ledger: input().ledger.map((r) => ({ ...r, id: r.id.replace('R3', 'R111') })),
    bindings: BINDINGS.map((b) => ({ ...b, id: b.id.replace('R3', 'R111') })),
  }));
  return FILES.map((f) => changed.find((c) => c.path === f.path) ?? f);
};
const judge = (files = migrated(), changes?: string) =>
  judgeObligations(legacyObligations(BASE), extract(files).guards, { candidate: changes }).problems;
const edited = (from: string, to: string) => migrated().map((f) => (f.path === A ? { ...f, text: f.text.replace(from, to) } : f));

describe('legacy obligations: a base with the ledger and no guards', () => {
  it('owes one thing per membership and check citation, and the migrated candidate pays all of them', () => {
    expect(legacyObligations(BASE)).toHaveLength(7);
    expect(judge()).toEqual([]);
  });

  it('fails a candidate that drops the guard of R111 and names R111', () => {
    expect(judge(edited("{ meta: { guards: ['R111.2'] } }, ", ''))).toEqual([
      `R111 ${A} :: outer helped: no guard of R111 declares it`,
    ]);
  });

  it('fails a dropped check guard', () => {
    const files = migrated().map((f) => ({ ...f, text: f.text.replace("guards: ['R1.1'], ", '') }));
    expect(judge(files)).toEqual(['R1 C7: no guard of R1 is declared on the check']);
  });

  it('is excused only by a change entry naming that membership', () => {
    const changes = `export const CHANGES = [{ from: 'R111 ${A} :: outer helped', to: null, reason: 'r', decision: 'd' }];`;
    expect(judge(edited("{ meta: { guards: ['R111.2'] } }, ", ''), changes)).toEqual([]);
  });

  it('owes nothing once the base declares guards, and nothing without a ledger', () => {
    expect(legacyObligations([...BASE.slice(0, 2), ...migrated()])).toEqual([]);
    expect(legacyObligations(FILES)).toEqual([]);
  });

  it('fails closed when the base bindings cannot be read', () => {
    const broken = [BASE[0], { path: 'qa/correction-cases.json', text: '{' }, ...FILES];
    expect(judgeObligations(legacyObligations(broken), [], {}))
      .toEqual({ problems: ['base qa/correction-cases.json: cannot read the bindings'], notes: [] });
  });
});

// One test membership and one check citation of R5, and the guards that pay them.
const owed = legacyObligations([
  { path: 'docs/qa/corrections.md', text: ledgerText(['R5', 'C7', ref('keeps')]) },
  { path: 'qa/correction-cases.json', text: JSON.stringify([binding('R5', 'keeps', 'keeps')]) },
]);
const guard = (over: Partial<Guard>): Guard =>
  ({ key: 'R5.1', correction: 'R5', kind: 'test', file: A, line: 1, describe: ['outer'], title: 'keeps', assertions: [], ...over });
const test = guard({});
const check = guard({ key: 'R5.2', kind: 'check', file: 'qa/src/checks/a.ts', describe: [], title: 'C7' });
const judged = (...guards: Guard[]) => judgeObligations(owed, guards, {});
const unpaid = (problem: string) => ({ problems: [problem], notes: [] });
const sameName = { file: A, describe: [], title: 'outer keeps' };

describe('legacy obligations: which guard pays', () => {
  it('accepts the right test and the right check, without a note', () => {
    expect(judged(test, check)).toEqual({ problems: [], notes: [] });
  });

  it.each<[string, Partial<Guard>]>([
    ['another correction', { correction: 'R6', key: 'R6.1' }],
    ['the wrong file', { file: 'qa/src/b.test.ts' }],
    ['the wrong test name', { title: 'other' }],
    ['a check with that file and name', { kind: 'check', ...sameName }],
    ['a journey with that file and name', { kind: 'journey', ...sameName }],
  ])('does not take %s for a test membership', (_name, over) => {
    expect(judged(guard(over), check)).toEqual(unpaid(`R5 ${A} :: outer keeps: no guard of R5 declares it`));
  });

  it.each<[string, Partial<Guard>]>([
    ['another correction', { correction: 'R6', key: 'R6.2' }],
    ['the wrong check id', { title: 'C8' }],
    ['a test titled with the check id', { kind: 'test' }],
    ['a journey titled with the check id', { kind: 'journey' }],
  ])('does not take %s for a check citation', (_name, over) => {
    expect(judged(test, { ...check, ...over })).toEqual(unpaid('R5 C7: no guard of R5 is declared on the check'));
  });
});
