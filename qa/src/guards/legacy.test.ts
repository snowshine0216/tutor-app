import { describe, expect, it } from 'vitest';
import { judgeObligations } from './compare';
import { extract } from './extract';
import { legacyObligations } from './legacy';
import { migrate } from './migrate';
import { A, BINDINGS, FILES, input, LEDGER } from './migrate-fixture';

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
    expect(judgeObligations(legacyObligations(broken), [], {}).problems.join('\n')).toContain('cannot read the bindings');
  });
});
