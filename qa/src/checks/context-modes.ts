// A computed member on a test's context can hide a mode. Ordinary helper parameters can be indexed freely.
import { descend, isFunction, literal, unwrap, type N } from '../guards/ast';

const isCall = (n: N) => n.type === 'CallExpression' || n.type === 'OptionalCallExpression';
const binding = (n: N): N => n.type === 'AssignmentPattern' ? n.left : n;
const identifier = (n: N): string | undefined => unwrap(n).type === 'Identifier' ? unwrap(n).name : undefined;
const nonliteral = (n: N) => literal(n) === undefined && !/^(?:Numeric|BigInt|Boolean|Null)Literal$/.test(n.type);
const computedKey = (n: N) => n.type === 'ObjectPattern' &&
  n.properties.some((p: N) => p.type === 'ObjectProperty' && p.computed && nonliteral(p.key));

type Binding = readonly [N, N];
const bindingsOf = (nodes: readonly N[]): Binding[] => nodes.flatMap(n => {
  if (n.type === 'VariableDeclarator' && n.init) return [[n.id, n.init] as const];
  return n.type === 'AssignmentExpression' && n.operator === '=' ? [[n.left, n.right] as const] : [];
});

const expand = (names: ReadonlySet<string | undefined>, aliases: Binding[]): ReadonlySet<string | undefined> => {
  const linked = aliases.filter(([to, from]) => names.has(identifier(from)) && identifier(to)).map(([to]) => identifier(to));
  const next = new Set([...names, ...linked]);
  return next.size === names.size ? names : expand(next, aliases);
};

const callbackNodes = (nodes: readonly N[], fromRunner: (n: N) => boolean): N[] => {
  const args = nodes.filter(n => isCall(n) && fromRunner(n.callee)).flatMap(n => (n.arguments as N[]).map(unwrap));
  const bindings = bindingsOf(nodes);
  const names = new Set(args.map(identifier).filter(name => name !== undefined));
  const referred = expand(names, bindings.map(([to, from]) => [from, to]));
  const declared = nodes.filter(n => n.type === 'FunctionDeclaration' && referred.has(n.id?.name));
  const assigned = bindings.filter(([to, from]) => referred.has(identifier(to)) && isFunction(unwrap(from)));
  return [...new Set([...args.filter(isFunction), ...declared, ...assigned.map(([, from]) => unwrap(from))])];
};

const contextLines = (callback: N): number[] => {
  const params = (callback.params as N[]).map(binding);
  const nodes = descend(callback.body);
  const bindings = bindingsOf(nodes);
  const roots = expand(new Set(params.map(identifier).filter(name => name !== undefined)), bindings);
  const fromContext = (n: N) => roots.has(identifier(n));
  const writes = new Set(bindings.map(([to]) => unwrap(to)));
  const members = nodes.filter(n => /^(?:Optional)?MemberExpression$/.test(n.type) &&
    n.computed && nonliteral(n.property) && fromContext(n.object) && !writes.has(n));
  const destructured = bindings.filter(([to, from]) => computedKey(to) && fromContext(from)).map(([to]) => to);
  return [...params.filter(computedKey), ...destructured, ...members].map(n => n.loc.start.line);
};

export const computedContextLines = (nodes: readonly N[], fromRunner: (n: N) => boolean): number[] =>
  callbackNodes(nodes, fromRunner).flatMap(contextLines);
