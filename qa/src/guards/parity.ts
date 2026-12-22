// One-time parity (spec section 7, PARITY): declared guards and ledger memberships are the same set, both ways. The only
// surplus is a sibling row of a parameterized declaration that the ledger binds for that correction, an additional key of
// a correction that is still fully bound, and any guard of a correction numbered above the ledger's highest row (declared
// only in code since the ledger froze). Deleted with G6.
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

const nameOf = (membershipText: string) => membershipText.slice(membershipText.indexOf(' :: ') + 4);

// Another layer's proof of a correction whose ledger memberships are all declared: a key of its own that pays none of
// them, on a name the ledger does not bind for that correction (a bound name elsewhere is a wrong file).
const additionalKey = (owed: ReadonlySet<string>, guards: readonly Guard[]) => {
  const declared = new Set(guards.flatMap(declaredBy));
  const paying = new Set(guards.filter((g) => declaredBy(g).some((m) => owed.has(m))).map((g) => g.key));
  return (g: Guard): boolean => {
    const bound = [...owed].filter((m) => m.startsWith(`${g.correction} `));
    const names = new Set(bound.filter((m) => m.includes(' :: ')).map(nameOf));
    return bound.length > 0 && bound.every((m) => declared.has(m)) && g.key.startsWith(`${g.correction}.`)
      && !paying.has(g.key) && !declaredBy(g).some((m) => names.has(nameOf(m)));
  };
};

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
  const additional = additionalKey(owed, guards);
  const frozen = guards.filter((g) => numberOf(g.correction) <= highest && !additional(g));
  return [
    ...problems,
    ...[...owed].filter((m) => !declared.has(m)).map((m) => `missing: ${m}`),
    ...[...new Set(frozen.flatMap((g) => surplusOf(g, owed)))].map((m) => `surplus: ${m}`),
  ];
};
