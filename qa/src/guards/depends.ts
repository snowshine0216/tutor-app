// What a callback or a table leans on in its own file, as text without layout or comments, so the comparison can show a
// change that leaves the callback itself as it was.
import { isFunction, kids, print, type N } from './ast';
import { isMember } from './matchers';
import type { Resolve } from './scope';

// Identifiers that are read: not a property or a key.
const read = (node: N): N[] => {
  if (node.type === 'Identifier') return [node];
  return kids(node).filter((k) => !(isMember(node) && k === node.property && !node.computed)
    && !(k === node.key && !node.computed && !node.shorthand)).flatMap(read);
};

// Every declaration of this file reached by name from the roots, itself not written inside one of them.
const reached = (roots: readonly N[], resolve: Resolve, wanted: (n: N) => boolean): N[] => {
  const outside = (n: N) => !roots.some((r) => n.start >= r.start && n.end <= r.end);
  const visit = (node: N, known: ReadonlySet<N>): ReadonlySet<N> => read(node)
    .flatMap((id) => resolve.declared(id.name, id)).filter((n) => wanted(n) && outside(n))
    .reduce((all, n) => (all.has(n) ? all : visit(n, new Set([...all, n]))), known);
  return [...roots.reduce<ReadonlySet<N>>((known, root) => visit(root, known), new Set<N>())];
};

const listed = (nodes: readonly N[]) => nodes.map(print).sort().join('\n');

/** The functions of the file the callback calls or passes on, directly or through one another. */
export const helpersOf = (callback: N, resolve: Resolve): string => listed(reached([callback], resolve, isFunction));

// `it.each(rows)(…)` and `describe.each`table`(…)`: what stands between the modifier and the title.
const tableOf = ({ callee }: N): N[] => {
  if (callee.type === 'CallExpression') return callee.arguments;
  return callee.type === 'TaggedTemplateExpression' ? [callee.quasi] : [];
};

/** The rows of the test's table and of the tables of its suites, with the declarations they are built from. */
export const rowsOf = (calls: readonly N[], resolve: Resolve): string => {
  const tables = calls.flatMap(tableOf);
  return tables.length ? [...tables.map(print), listed(reached(tables, resolve, () => true))].join('\n') : '';
};
