// The nodes of a function body that can run: all but a named function nobody names, which is certain never to run.
// An early return or a false condition is not judged; the comparison notes it as `body changed`.
import { descend, isFunction, kids, type N } from './ast';
import type { Resolve } from './scope';

const binding = (n: N): N | undefined => {
  if (n.type === 'FunctionDeclaration') return n.id ?? undefined;
  return n.type === 'VariableDeclarator' && isFunction(n.init) && n.id.type === 'Identifier' ? n.id : undefined;
};

const functionOf = (n: N): N | undefined => binding(n) ? (n.type === 'FunctionDeclaration' ? n : n.init) : undefined;

const PROPERTY_KEYS = /^(ObjectProperty|ObjectMethod|ClassMethod|ClassProperty|ClassAccessorProperty)$/;
const propertyName = (n: N): N | undefined => {
  if (n.computed) return undefined;
  if (n.type === 'MemberExpression' || n.type === 'OptionalMemberExpression') return n.property;
  return PROPERTY_KEYS.test(n.type) && !n.shorthand ? n.key : undefined;
};

const nonReference = (n: N): N | undefined => {
  if (n.type === 'FunctionExpression') return n.id ?? undefined;
  return binding(n) ?? propertyName(n);
};

/** `children` of a node as they can run, for one file. */
export const reachable = (program: N, resolve: Resolve): ((node: N) => N[]) => {
  const all = descend(program);
  const nonReferences = new Set(all.flatMap((n) => nonReference(n) ?? []));
  const named = new Set(all.flatMap((n) =>
    n.type === 'Identifier' && !nonReferences.has(n) ? resolve(n.name, n) ?? [] : []));
  const dead = (n: N) => {
    const fn = functionOf(n);
    return n.generator || (fn && !named.has(fn));
  };
  return (node) => kids(node).filter((child) => !dead(child));
};
