// The describe titles around a place, as they are when it runs. A function passed to a suite by name takes that suite's
// path; a function that is run any other way has no path that can be read for certain.
import { descend, isFunction, kids, type N } from './ast';
import { resolver } from './scope';

type Around = { suites: readonly N[]; unread: boolean };
type File = { parents: ReadonlyMap<N, N>; uses: (fn: N, name: string) => N[]; isSuite: (call: N) => boolean };

const UNREAD: Around = { suites: [], unread: true };
const isCall = (n: N) => n.type === 'CallExpression' || n.type === 'NewExpression' || n.type === 'OptionalCallExpression';

// Written where it runs: an argument of a call, or called at once.
const inline = (fn: N, up: N) => isCall(up) && (up.callee === fn || up.arguments.includes(fn));
const detached = (node: N, up: N) => (isFunction(node) || /Method$/.test(node.type)) && !inline(node, up);

const nameOf = (fn: N, up: N): string | undefined => {
  if (fn.type === 'FunctionDeclaration') return fn.id?.name;
  return up.type === 'VariableDeclarator' && up.id.type === 'Identifier' ? up.id.name : undefined;
};

const exported = (node: N | undefined, file: File): boolean => {
  if (!node || isCall(node) || node.type === 'BlockStatement') return false;
  return /^Export/.test(node.type) || exported(file.parents.get(node), file);
};

// The one `describe('…', name)` that runs the function, when nothing else names it.
const suiteUse = (fn: N, up: N, file: File): N | undefined => {
  const name = nameOf(fn, up);
  if (!name || exported(up, file)) return undefined;
  const [use, ...rest] = file.uses(fn, name);
  const call = use && !rest.length ? file.parents.get(use)! : undefined;
  return call && isCall(call) && file.isSuite(call) && call.arguments.indexOf(use) > 0 ? use : undefined;
};

const around = (node: N, file: File, seen: ReadonlySet<N>): Around => {
  const up = file.parents.get(node);
  if (!up) return { suites: [], unread: false };
  if (detached(node, up)) {
    const use = seen.has(node) ? undefined : suiteUse(node, up, file);
    return use ? around(use, file, new Set([...seen, node])) : UNREAD;
  }
  const outer = around(up, file, seen);
  return isCall(up) && file.isSuite(up) ? { ...outer, suites: [...outer.suites, up] } : outer;
};

// Identifiers that are read as a value: not the name being declared, a property or a key.
const isValue = (id: N, up: N) => up.id !== id && !(up.property === id && !up.computed)
  && !(up.key === id && !up.computed && !up.shorthand);

export const suitesAround = (program: N, isSuite: (call: N) => boolean): ((node: N) => Around) => {
  const all = descend(program);
  const parents = new Map(all.flatMap((up) => kids(up).map((child): [N, N] => [child, up])));
  const resolve = resolver(program);
  const values = all.filter((n) => n.type === 'Identifier' && isValue(n, parents.get(n)!));
  const uses = (fn: N, name: string) => values.filter((id) => id.name === name && resolve(name, id) === fn);
  return (node) => around(node, { parents, uses, isSuite }, new Set());
};
