import type { LedgerRow } from './checks/corrections';
import type { TestRow } from './evidence';

export type Binding = { id: string; ref: string; names: readonly string[] };
const key = (id: string, ref: string) => id + ' ' + ref;

const memberProblems = (file: string, name: string, tests: readonly TestRow[]) => {
  const hits = tests.filter(t => t.file === file && t.name === name);
  if (hits.length !== 1) return [(hits.length ? 'ambiguous' : 'missing') + ' case ' + name];
  return hits[0].status === 'passed' ? [] : [hits[0].status + ' case ' + name];
};

const groupProblems = (ref: string, group: Binding, tests: readonly TestRow[]) => {
  const file = ref.match(/^test:\s*(\S+)\s*::\s*.+$/)?.[1];
  if (!file || !group.names.length || new Set(group.names).size !== group.names.length) {
    return ['invalid or empty case group'];
  }
  return group.names.flatMap(name => memberProblems(file, name, tests));
};

// Bind the human-readable citation to reviewed full Vitest names, never a substring of this run.
export const assessCorrections = (
  rows: readonly LedgerRow[], bindings: readonly Binding[], tests: readonly TestRow[], passedChecks: readonly string[],
) => {
  const problems: string[] = [];
  const used = new Set<string>();
  if (!rows.length || new Set(rows.map(r => r.id)).size !== rows.length) problems.push('empty or duplicate ledger IDs');
  for (const row of rows) {
    if (!row.enforcers.length) problems.push(row.id + ' has no enforcer');
    for (const ref of row.enforcers) {
      const id = key(row.id, ref);
      if (used.has(id)) problems.push('duplicate citation ' + id);
      used.add(id);
      if (!ref.startsWith('test:')) {
        if (!passedChecks.includes(ref)) problems.push('unproven ' + id);
        continue;
      }
      const matches = bindings.filter(b => b.id === row.id && b.ref === ref);
      if (matches.length !== 1) problems.push('expected one binding for ' + id);
      else problems.push(...groupProblems(ref, matches[0], tests).map(reason => id + ': ' + reason));
    }
  }
  for (const b of bindings) if (!used.has(key(b.id, b.ref))) problems.push('orphan ' + key(b.id, b.ref));
  return { rows: rows.length, groups: bindings.length, members: bindings.reduce((n, b) => n + b.names.length, 0), problems };
};
