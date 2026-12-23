// Which function a name stands for at a place in a file: the nearest enclosing declaration of it, by lexical scope.
import { descend, isFunction, kids, type N } from './ast';

// Null: the name is declared there, but not as a function of this file (a parameter, an import, any other value).
type Binding = [name: string, fn: N | null, init?: N | null];
// `values`: every function the name is ever given here; `changed`: it is written again after its declaration.
type Held = { fn: N | null; values: N[]; inits: N[]; changed: boolean };
type Scope = { names: ReadonlyMap<string, Held>; up?: Scope };

const opaque = (names: string[]): Binding[] => names.map((name) => [name, null]);

const patternNames = (p: N | null): string[] => {
  if (!p) return [];
  if (p.type === 'Identifier') return [p.name];
  if (p.type === 'ObjectPattern') return p.properties.flatMap((q: N) => patternNames(q.type === 'RestElement' ? q : q.value));
  if (p.type === 'ArrayPattern') return p.elements.flatMap(patternNames);
  return patternNames(p.left ?? p.argument ?? p.parameter ?? null);
};

const variables = (node: N): Binding[] => node.declarations.flatMap((d: N): Binding[] => (
  d.id.type === 'Identifier' ? [[d.id.name, isFunction(d.init) ? d.init : null, d.init]] : opaque(patternNames(d.id))
));

const declaredBy = (s: N): Binding[] => {
  if (/^Export.*Declaration$/.test(s.type)) return s.declaration ? declaredBy(s.declaration) : [];
  if (s.type === 'ImportDeclaration') return opaque(s.specifiers.map((i: N) => i.local.name));
  if (s.type === 'VariableDeclaration') return s.kind === 'var' ? [] : variables(s);
  if (s.id?.type !== 'Identifier') return [];
  return [[s.id.name, s.type === 'FunctionDeclaration' ? s : null]];
};

// `var` belongs to the whole function or module, however deep the block that writes it.
const hoisted = (node: N): Binding[] => kids(node).filter((child) => !isFunction(child)).flatMap((child) => [
  ...(child.type === 'VariableDeclaration' && child.kind === 'var' ? variables(child) : []),
  ...hoisted(child),
]);

const statements = (list: readonly N[]): Binding[] => list.flatMap(declaredBy);

const ownFunction = (node: N): Binding[] => [
  ...(node.type === 'FunctionExpression' && node.id ? [[node.id.name, node] as Binding] : []),
  ...opaque(node.params.flatMap(patternNames)),
  ...hoisted(node),
];

const bindings = (node: N): Binding[] | undefined => {
  if (isFunction(node) || /Method$/.test(node.type)) return ownFunction(node);
  if (node.type === 'Program' || node.type === 'TSModuleBlock' || node.type === 'StaticBlock') return [...hoisted(node), ...statements(node.body)];
  if (node.type === 'BlockStatement') return statements(node.body);
  if (node.type === 'SwitchStatement') return statements(node.cases.flatMap((c: N) => c.consequent));
  if (node.type === 'CatchClause') return opaque(patternNames(node.param));
  if (node.type === 'ClassExpression') return opaque(node.id ? [node.id.name] : []);
  const head = /^For/.test(node.type) ? node.init ?? node.left : undefined;
  return head?.type === 'VariableDeclaration' && head.kind !== 'var' ? variables(head) : undefined;
};

const hold = (all: readonly Binding[]): Map<string, Held> => new Map(all.map(([name, fn]) => {
  const same = all.filter(([other]) => other === name);
  const inits = same.flatMap(([, , init]) => init ?? []);
  return [name, { fn, values: same.flatMap(([, value]) => value ?? []), inits, changed: same.length > 1 }];
}));

const placed = (node: N, up: Scope | undefined): [N, Scope][] => {
  const own = bindings(node);
  const scope = own ? { names: hold(own), up } : up!;
  return [[node, scope], ...kids(node).flatMap((child) => placed(child, scope))];
};

const lookup = (scope: Scope | undefined, name: string): { held: Held; scope: Scope } | undefined => {
  if (!scope) return undefined;
  const held = scope.names.get(name);
  return held ? { held, scope } : lookup(scope.up, name);
};

// Assignments are marked on the binding they write, wherever in the file they stand.
const assign = (node: N, scopes: ReadonlyMap<N, Scope>): void => {
  const written = node.type === 'AssignmentExpression' || /^For(In|Of)/.test(node.type);
  if (!written) return;
  patternNames(node.left).forEach((name) => {
    const held = lookup(scopes.get(node), name)?.held;
    if (!held) return;
    held.changed = true;
    if (isFunction(node.right)) held.values.push(node.right);
  });
};

export type Resolve = {
  /** The function of this file that `name` stands for where `at` is written; undefined when it cannot be read. */
  (name: string, at: N): N | undefined;
  /** Every function or initial value this file gives the name, for showing changes to them. */
  declared(name: string, at: N): readonly N[];
  /** The functions a name that is written again has held: none of them can be trusted to be the one that runs. */
  reassigned(name: string, at: N): readonly N[];
  /** Declared below module level around `at`, so it hides an import or a global of that name. */
  shadowed(name: string, at: N): boolean;
};

const read = (program: N): Resolve => {
  const scopes = new Map(placed(program, undefined));
  descend(program).forEach((node) => assign(node, scopes));
  const find = (name: string, at: N) => lookup(scopes.get(at), name);
  const resolve = (name: string, at: N) => {
    const held = find(name, at)?.held;
    return held && !held.changed ? held.fn ?? undefined : undefined;
  };
  const reassigned = (name: string, at: N) => {
    const held = find(name, at)?.held;
    return held?.changed ? held.values : [];
  };
  const declared = (name: string, at: N) => {
    const held = find(name, at)?.held;
    return held ? [...new Set([...held.values, ...held.inits])] : [];
  };
  return Object.assign(resolve, { declared, reassigned, shadowed: (name: string, at: N) => !!find(name, at)?.scope.up });
};

// The assertion reader and the suite paths ask about the same file.
const known = new WeakMap<N, Resolve>();
export const resolver = (program: N): Resolve => {
  const resolve = known.get(program) ?? read(program);
  known.set(program, resolve);
  return resolve;
};
