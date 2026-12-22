// S4 (spec section 4): what a staged change does to the guard declarations. Removing or editing a declaration and any
// change to the list of change entries need the parent; a new guard does not.
import type { SourceFile } from '../checks/types';
import { CHANGES_PATH, readChangeList } from './change-list';
import { extract } from './extract';

export type Drift = { path: string; what: string };
/** The other parent of a merge and the common ancestor of both, over the same paths. */
export type Merge = { theirs: readonly SourceFile[]; base: readonly SourceFile[] };
/** One thing a tree declares, keyed by everything about it that needs approval to change. */
type State = ReadonlyMap<string, Drift & { entry: boolean }>;

const guardItems = (files: readonly SourceFile[]) => extract(files).guards.map((g): [string, Drift & { entry: boolean }] => [
  JSON.stringify([g.key, g.file, g.describe, g.title, [...g.cases ?? []].sort()]),
  { path: g.file, what: `removes or changes the guard ${g.key}`, entry: false },
]);

const entryItems = (files: readonly SourceFile[]) => {
  const list = readChangeList(files.find((f) => f.path === CHANGES_PATH)?.text);
  const items = [...list.changes.map((c) => JSON.stringify(c)), ...list.problems];
  return items.map((item): [string, Drift & { entry: boolean }] =>
    [item, { path: CHANGES_PATH, what: `adds, edits or removes a change entry: ${item}`, entry: true }]);
};

const state = (files: readonly SourceFile[]): State => new Map([...guardItems(files), ...entryItems(files)]);

// Declarations of `from` that `to` lost, and change entries that differ either way.
const differing = (from: State, to: State): string[] => [
  ...[...from.keys()].filter((k) => !to.has(k)),
  ...[...to].filter(([k, v]) => v.entry && !from.has(k)).map(([k]) => k),
];

// A difference from one parent is the other parent's own change when the result takes it as that parent has it.
const fresh = (parent: State, other: State, base: State, now: State) => differing(parent, now)
  .filter((k) => !(other.has(k) === now.has(k) && parent.has(k) === base.has(k)));

export const guardDrift = (index: readonly SourceFile[], head: readonly SourceFile[], merge?: Merge): Drift[] => {
  const [now, ours] = [state(index), state(head)];
  if (!merge) return differing(ours, now).map((k) => (ours.get(k) ?? now.get(k))!);
  const [theirs, base] = [state(merge.theirs), state(merge.base)];
  const found = [...fresh(ours, theirs, base, now), ...fresh(theirs, ours, base, now)];
  return [...new Set(found)].map((k) => (ours.get(k) ?? theirs.get(k) ?? now.get(k))!);
};
