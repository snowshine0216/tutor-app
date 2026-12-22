// Which Playwright steps a journey spec declares (N16). A step counts only when a `step(page, info, n, 'name', ...)` or
// `viewportStep(...)` call sits in code reachable from a `test(...)` callback of the spec: through functions declared in the
// same module and through functions imported from local modules, transitively. Reachability follows a call (`f()`, `ns.f()`)
// and a function passed as an argument (`step(..., f)`); a helper that is only imported contributes nothing. Pure: the caller
// supplies the file reader. Parsed with @babel/parser, as C9 and C10 are.
import { parse } from '@babel/parser';
import { dirname, join, normalize } from 'node:path/posix';

export type Reader = (path: string) => string | undefined;

type N = { type: string; start: number; [key: string]: any };
type Binding = { module: string; name: string };
type Mod = { path: string; fns: Map<string, N>; imports: Map<string, Binding>; ast: N[] };
type Unit = { module: string; key: string; node: N };
type Graph = ReadonlyMap<string, Mod>;
type Found = { module: string; start: number; labels: string[] };

const FN = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
const SKIPPED = new Set(['loc', 'extra', 'leadingComments', 'trailingComments', 'innerComments', 'range']);
const isNode = (v: unknown): v is N => typeof v === 'object' && v !== null && typeof (v as N).type === 'string';
const kids = (n: N): N[] => Object.entries(n).filter(([k]) => !SKIPPED.has(k)).flatMap(([, v]) => (Array.isArray(v) ? v : [v]).filter(isNode));
const descend = (n: N): N[] => [n, ...kids(n).flatMap(descend)];
const callsIn = (n: N) => descend(n).filter((x) => x.type === 'CallExpression' || x.type === 'OptionalCallExpression');

const stepKind = (c: N): 'step' | 'viewportStep' | undefined => (c.callee.type === 'Identifier' && (c.callee.name === 'step' || c.callee.name === 'viewportStep') ? c.callee.name : undefined);

const declarations = (stmt: N): N[] => {
  const d = stmt.type === 'ExportNamedDeclaration' ? stmt.declaration : stmt;
  if (!d) return [];
  return d.type === 'VariableDeclaration' ? d.declarations : [d];
};

const namedFns = (body: N[]): Map<string, N> =>
  new Map(body.flatMap(declarations).flatMap((d) => {
    const fn = FN.has(d.type) ? d : d.init;
    return d.id?.name && fn && FN.has(fn.type) ? [[d.id.name as string, fn as N] as const] : [];
  }));

const resolveLocal = (from: string, source: string): string | undefined =>
  source.startsWith('.') ? `${normalize(join(dirname(from), source))}.ts` : undefined;

const bindingOf = (sp: N, module: string): Binding => {
  if (sp.type === 'ImportSpecifier') return { module, name: sp.imported.name ?? sp.imported.value };
  return { module, name: sp.type === 'ImportNamespaceSpecifier' ? '*' : 'default' };
};

const importsOf = (path: string, body: N[]): Map<string, Binding> =>
  new Map(body.filter((s) => s.type === 'ImportDeclaration').flatMap((s) => {
    const module = resolveLocal(path, s.source.value);
    return module ? s.specifiers.map((sp: N) => [sp.local.name as string, bindingOf(sp, module)] as const) : [];
  }));

const parseModule = (path: string, text: string): Mod => {
  const body = (parse(text, { sourceType: 'module', errorRecovery: true, plugins: ['typescript'] }).program as unknown as { body: N[] }).body;
  return { path, fns: namedFns(body), imports: importsOf(path, body), ast: body };
};

const loadGraph = (paths: string[], read: Reader, graph: Graph): Graph => {
  const parsed = [...new Set(paths)].filter((p) => !graph.has(p)).flatMap((p) => { const text = read(p); return text === undefined ? [] : [parseModule(p, text)]; });
  if (!parsed.length) return graph;
  const next = new Map([...graph, ...parsed.map((m) => [m.path, m] as const)]);
  return loadGraph(parsed.flatMap((m) => [...m.imports.values()].map((b) => b.module)), read, next);
};

// The function an expression names: a local declaration, an imported one, or `ns.name` of a namespace import.
const targetOf = (expr: N, mod: Mod): Binding | undefined => {
  if (expr.type === 'MemberExpression' && expr.object.type === 'Identifier') {
    const ns = mod.imports.get(expr.object.name);
    return ns?.name === '*' && expr.property.name ? { module: ns.module, name: expr.property.name } : undefined;
  }
  if (expr.type !== 'Identifier') return undefined;
  return mod.imports.get(expr.name) ?? { module: mod.path, name: expr.name };
};

const unitOf = (expr: N, mod: Mod, graph: Graph): Unit[] => {
  const t = targetOf(expr, mod);
  const node = t && graph.get(t.module)?.fns.get(t.name);
  return t && node ? [{ module: t.module, key: `${t.module}#${t.name}`, node }] : [];
};

type Aliases = ReadonlyMap<string, N>;
const aliasesIn = (body: N[], outer: Aliases): Aliases => new Map([
  ...outer,
  ...body.filter(s => s.type === 'VariableDeclaration' && s.kind === 'const').flatMap(declarations)
    .filter(d => d.id.type === 'Identifier' && ['Identifier', 'MemberExpression'].includes(d.init?.type)).map(d => [d.id.name as string, d.init as N] as const),
]);

const resolve = (expr: N, aliases: Aliases, seen: string[] = []): N => {
  const next = expr.type === 'Identifier' && aliases.get(expr.name);
  return next && !seen.includes(expr.name) ? resolve(next, aliases, [...seen, expr.name]) : expr;
};

const resolvedCalls = (node: N, outer: Aliases): N[] => {
  const aliases = node.type === 'BlockStatement' ? aliasesIn(node.body, outer) : outer;
  const nested = kids(node).flatMap(child => resolvedCalls(child, aliases));
  if (node.type !== 'CallExpression' && node.type !== 'OptionalCallExpression') return nested;
  const args = node.arguments.map((arg: N) => resolve(arg, aliases));
  return [{ ...node, callee: resolve(node.callee, aliases), arguments: args }, ...nested];
};

const callsOf = (unit: Unit, graph: Graph) => resolvedCalls(unit.node.body, aliasesIn(graph.get(unit.module)!.ast, new Map()));

const reachedFrom = (unit: Unit, graph: Graph): Unit[] => {
  const mod = graph.get(unit.module)!;
  // The step primitives are the counted calls, not helpers to look into (steps.ts forwards its own arguments).
  return callsOf(unit, graph).flatMap((c) => [...(stepKind(c) ? [] : [c.callee]), ...c.arguments].flatMap((e: N) => unitOf(e, mod, graph)));
};

const closure = (frontier: Unit[], seen: ReadonlyMap<string, Unit>, graph: Graph): ReadonlyMap<string, Unit> => {
  const fresh = frontier.filter((u) => !seen.has(u.key));
  if (!fresh.length) return seen;
  return closure(fresh.flatMap((u) => reachedFrom(u, graph)), new Map([...seen, ...fresh.map((u) => [u.key, u] as const)]), graph);
};

const isTestCall = (c: N) => c.callee.type === 'Identifier' && c.callee.name === 'test';
const testUnits = (mod: Mod): (Unit & { title: string })[] =>
  mod.ast.flatMap(callsIn).filter(isTestCall).flatMap((c) => c.arguments.filter((a: N) => FN.has(a.type)).map((node: N) => ({ title: c.arguments[0].value, module: mod.path, key: `${mod.path}#test@${node.start}`, node })));

const stepCall = (c: N, unit: Unit): Found[] => {
  const kind = stepKind(c);
  if (!kind) return [];
  const [n, name] = [c.arguments[2], c.arguments[3]];
  if (n?.type !== 'NumericLiteral' || name?.type !== 'StringLiteral') throw new Error(`Could not read a ${kind} call in ${unit.key}: its number and name must be literals`);
  const label = `${n.value} ${name.value}`;
  return [{ module: unit.module, start: c.start, labels: kind === 'step' ? [label] : [`${label}-1280`, `${label}-390`] }];
};

/** The step labels the spec declares: the spec's own first, then its direct imports in import order, then deeper helper modules. */
const labels = (root: Mod, graph: Graph, tests: Unit[]) => {
  const spec = root.path;
  const units = [...closure(tests, new Map(), graph).values()];
  const found = units.flatMap((u) => callsOf(u, graph).flatMap((c) => stepCall(c, u)));
  const direct = [...root.imports.values()].map((b) => b.module);
  const rank = (m: string) => (m === spec ? -1 : direct.includes(m) ? direct.indexOf(m) : direct.length);
  const ordered = [...found].sort((a, b) => rank(a.module) - rank(b.module) || a.module.localeCompare(b.module) || a.start - b.start);
  return ordered.flatMap((f) => f.labels);
};

const declarationsFor = (spec: string, read: Reader) => {
  const graph = loadGraph([spec], read, new Map());
  const root = graph.get(spec);
  if (!root) throw new Error(`Cannot read ${spec}`);
  return { graph, root, tests: testUnits(root) };
};

export const declaredSteps = (spec: string, read: Reader) => {
  const { graph, root, tests } = declarationsFor(spec, read);
  return labels(root, graph, tests);
};

export const caseSteps = (spec: string, read: Reader): Record<string, string[]> => {
  const { graph, root, tests } = declarationsFor(spec, read);
  return Object.fromEntries(tests.map(test => [test.title, labels(root, graph, [test])]));
};
