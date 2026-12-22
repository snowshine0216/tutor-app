// One-time parity (spec section 7, PARITY): declared guards and ledger memberships are the same set, both ways. The only
// surplus is a sibling row of a parameterized declaration that the ledger binds for that correction, and any guard of a
// correction numbered above the ledger's highest row (declared only in code since the ledger froze). Deleted with G6.
import type { LedgerRow } from '../checks/corrections';
import type { Binding } from '../correction-proof';
import { wantedFrom, type Wanted } from './migrate-plan';
import { expectedNames } from './prove';
import type { Guard } from './types';

const membership = (w: Wanted) => (w.kind === 'check' ? `${w.correction} ${w.check}` : `${w.correction} ${w.file} :: ${w.name}`);

const declaredBy = (g: Guard): string[] => (
  g.kind === 'check' ? [`${g.correction} ${g.title}`] : expectedNames(g).map((n) => `${g.correction} ${g.file} :: ${n}`)
);

// Cases that are not simply the describe path and title came from more than one plain declaration.
const parameterized = (g: Guard) => !!g.cases && !g.cases.includes([...g.describe, g.title].join(' '));

const numberOf = (correction: string) => Number(correction.slice(1));

const surplusOf = (g: Guard, owed: ReadonlySet<string>): string[] => {
  const declared = declaredBy(g);
  const extra = declared.filter((m) => !owed.has(m));
  return parameterized(g) && extra.length < declared.length ? [] : extra;
};

export const parity = (ledger: readonly LedgerRow[], bindings: readonly Binding[], guards: readonly Guard[]): string[] => {
  const { wanted, problems } = wantedFrom(ledger, bindings);
  const owed = new Set(wanted.map(membership));
  const declared = new Set(guards.flatMap(declaredBy));
  const highest = Math.max(0, ...ledger.map((r) => numberOf(r.id)));
  const frozen = guards.filter((g) => numberOf(g.correction) <= highest);
  return [
    ...problems,
    ...[...owed].filter((m) => !declared.has(m)).map((m) => `missing: ${m}`),
    ...[...new Set(frozen.flatMap((g) => surplusOf(g, owed)))].map((m) => `surplus: ${m}`),
  ];
};
