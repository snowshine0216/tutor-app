// The nodes of a function body that can run: all but a named function nobody names, which is certain never to run.
// An early return or a false condition is not judged; the comparison notes it as `body changed`.
import { descend, isFunction, kids, type N } from './ast';

const binding = (n: N): N | undefined => {
  if (n.type === 'FunctionDeclaration') return n.id ?? undefined;
  return n.type === 'VariableDeclarator' && isFunction(n.init) && n.id.type === 'Identifier' ? n.id : undefined;
};

/** `children` of a node as they can run, for one file. */
export const reachable = (program: N): ((node: N) => N[]) => {
  const all = descend(program);
  const bindings = new Set(all.flatMap((n) => binding(n) ?? []));
  const named = new Set(all.filter((n) => n.type === 'Identifier' && !bindings.has(n)).map((n) => n.name));
  const dead = (n: N) => !!binding(n) && !named.has(binding(n)!.name);
  return (node) => kids(node).filter((child) => !dead(child));
};
