// What the ledger asks to be declared, in ledger order: one entry per bound test name and per check citation.
import type { LedgerRow } from '../checks/corrections';
import type { Binding } from '../correction-proof';

export type Wanted =
  | { kind: 'test'; correction: string; file: string; name: string }
  | { kind: 'check'; correction: string; check: string };
export type Plan = { wanted: Wanted[]; problems: string[] };

const planned = (wanted: Wanted[] = [], problems: string[] = []): Plan => ({ wanted, problems });
const join = (parts: readonly Plan[]): Plan => planned(parts.flatMap((p) => p.wanted), parts.flatMap((p) => p.problems));

const citation = (correction: string, ref: string, bindings: readonly Binding[]): Plan => {
  if (/^C\d+$/.test(ref)) return planned([{ kind: 'check', correction, check: ref }]);
  const file = ref.match(/^test:\s*(\S+)\s*::\s*.+$/)?.[1];
  if (!file) return planned([], [`${correction}: cannot declare the enforcer "${ref}"`]);
  const matches = bindings.filter((b) => b.id === correction && b.ref === ref);
  if (matches.length !== 1 || !matches[0].names.length) return planned([], [`${correction}: expected one binding with names for ${ref}`]);
  return planned(matches[0].names.map((name) => ({ kind: 'test', correction, file, name })));
};

export const wantedFrom = (ledger: readonly LedgerRow[], bindings: readonly Binding[]): Plan =>
  join(ledger.flatMap((row) => row.enforcers.map((ref) => citation(row.id, ref, bindings))));
