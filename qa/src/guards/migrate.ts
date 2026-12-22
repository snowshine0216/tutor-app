// Migration (spec section 6, G3): writes the ledger's memberships and check citations onto the bound declarations as
// guard metadata. Pure and rerunnable: a declared key keeps its number. Deleted with the ledger (G6).
import type { LedgerRow } from '../checks/corrections';
import type { SourceFile } from '../checks/types';
import type { Binding } from '../correction-proof';
import { CHANGES_PATH, readChangeList } from './change-list';
import { extract } from './extract';
import { applyEdits } from './migrate-edit';
import { newKeys, type Claim } from './migrate-keys';
import type { Declaration, LocatedRow } from './migrate-locate';
import { wantedFrom } from './migrate-plan';
import { sitesFor, type Site, type Sited } from './migrate-sites';
import { wrapCases } from './wrap-cases';

export type { LocatedRow } from './migrate-locate';
export type Input = {
  files: readonly SourceFile[]; ledger: readonly LedgerRow[]; bindings: readonly Binding[]; run: readonly LocatedRow[];
};
/** `siblings` are declared cases the ledger does not bind, as `<key> <file>: <name>`. */
export type Migration = { changed: SourceFile[]; problems: string[]; siblings: string[] };

const claimsOf = (entries: readonly Sited[]): Claim[] => entries.flatMap(({ wanted, site }) => (
  site ? [{ site: site.id, correction: wanted.correction, existing: site.existing }] : []
));

const taken = (files: readonly SourceFile[]): string[] => [
  ...extract(files).guards.map((g) => g.key),
  ...readChangeList(files.find((f) => f.path === CHANGES_PATH)?.text).changes.map((c) => c.from),
];

const rewrite = (file: SourceFile, sites: readonly Site[], keys: ReadonlyMap<string, readonly string[]>) => {
  const results = sites.filter((s) => s.path === file.path)
    .map((s) => ({ site: s, ...s.edit([...s.existing, ...keys.get(s.id) ?? []]) }));
  const edited = { path: file.path, text: applyEdits(file.text, results.flatMap((r) => r.edits)) };
  return {
    file: results.length ? { path: file.path, text: wrapCases(edited) } : edited,
    problems: results.flatMap((r) => (r.problem ? [`${file.path}:${r.site.line}: ${r.problem}`] : [])),
  };
};

const unbound = (entries: readonly Sited[], declarations: readonly Declaration[], keys: ReadonlyMap<string, readonly string[]>) =>
  entries.flatMap(({ wanted, site }) => {
    if (wanted.kind !== 'test' || !site) return [];
    const bound = new Set(entries.flatMap((e) => (e.wanted.kind === 'test' && e.wanted.correction === wanted.correction ? [e.wanted.name] : [])));
    const key = [...site.existing, ...keys.get(site.id) ?? []].find((k) => k.startsWith(`${wanted.correction}.`));
    const names = declarations.find((d) => d.id === site.id)!.names;
    return names.filter((n) => !bound.has(n)).map((n) => `${key} ${wanted.file}: ${n}`);
  });

export const migrate = ({ files, ledger, bindings, run }: Input): Migration => {
  const plan = wantedFrom(ledger, bindings);
  const { entries, declarations } = sitesFor(plan.wanted, files, run);
  const keys = newKeys(claimsOf(entries), taken(files));
  const sites = [...new Map(entries.flatMap((e) => (e.site ? [[e.site.id, e.site] as const] : []))).values()];
  const results = files.map((f) => rewrite(f, sites, keys));
  const next = results.map((r) => r.file);
  const found = [...plan.problems, ...entries.flatMap((e) => (e.problem ? [e.problem] : [])), ...results.flatMap((r) => r.problems)];
  const unread = extract(next).problems.map((p) => `${p.key ?? '-'} ${p.path}:${p.line} ${p.message}`);
  const problems = [...new Set([...found, ...unread])];
  const changed = problems.length ? [] : next.filter((f, i) => f.text !== files[i].text);
  return { changed, problems, siblings: [...new Set(unbound(entries, declarations, keys))] };
};
