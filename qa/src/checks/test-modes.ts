// Focus and skip modes in any spelling: it.only, it['only'], (it as any).only, const { only } = it, const t = it; t.only.
import { descend, keyName, literal, unwrap, type N } from '../guards/ast';
import { computedContextLines } from './context-modes';

export const TEST_MODES: ReadonlySet<string> = new Set(['only', 'skip', 'skipIf', 'runIf', 'todo', 'fixme', 'fail', 'fails']);
const TEST_ROOTS = ['it', 'test', 'describe', 'suite', 'bench'];
const RUNNERS = new Set(['vitest', '@playwright/test']);
const isMember = (n: N) => n.type === 'MemberExpression' || n.type === 'OptionalMemberExpression';

/** The name a chain starts with: `it` for it.each(rows), (it as any)['only'] and it.each`…`. */
const rootOf = (node: N): string | undefined => {
  const n = unwrap(node);
  if (n.type === 'Identifier') return n.name;
  if (isMember(n)) return rootOf(n.object);
  if (n.type === 'CallExpression' || n.type === 'OptionalCallExpression') return rootOf(n.callee);
  return n.type === 'TaggedTemplateExpression' ? rootOf(n.tag) : undefined;
};

const importedRoots = (nodes: readonly N[]): string[] => nodes
  .filter(n => n.type === 'ImportDeclaration' && RUNNERS.has(n.source.value))
  .flatMap(n => n.specifiers.filter((s: N) => TEST_ROOTS.includes(s.imported?.name ?? s.imported?.value)).map((s: N) => s.local.name));

const namespaces = (nodes: readonly N[]): string[] => nodes
  .filter(n => n.type === 'ImportDeclaration' && RUNNERS.has(n.source.value))
  .flatMap(n => n.specifiers.filter((s: N) => s.type === 'ImportNamespaceSpecifier').map((s: N) => s.local.name));

/** A variable made from a test function is a test function too, also through a second variable. */
const withAliases = (declared: readonly N[], roots: ReadonlySet<string>): ReadonlySet<string> => {
  const next = new Set([...roots, ...declared.filter(d => d.id.type === 'Identifier' && roots.has(rootOf(d.init) ?? '')).map(d => d.id.name)]);
  return next.size === roots.size ? roots : withAliases(declared, next);
};

const memberMode = (n: N): boolean => {
  if (n.computed && n.property.type === 'NumericLiteral') return false;
  const name = n.computed ? literal(n.property) : n.property.name;
  return name === undefined || TEST_MODES.has(name);
};

const takenMode = (d: N): boolean => d.id.type === 'ObjectPattern' &&
  d.id.properties.some((p: N) => p.type === 'RestElement' || TEST_MODES.has(keyName(p) ?? 'only'));

/** Lines that use a mode, or a computed name that could be one. */
export const testModeLines = (program: N): number[] => {
  const nodes = descend(program);
  const declared = nodes.filter(n => n.type === 'VariableDeclarator' && n.init);
  const roots = withAliases(declared, new Set([...TEST_ROOTS, ...importedRoots(nodes)]));
  const fromTest = (n: N) => roots.has(rootOf(n) ?? '');
  const modes = [...nodes.filter(n => isMember(n) && fromTest(n) && memberMode(n)), ...declared.filter(d => fromTest(d.init) && takenMode(d))];
  const runners = withAliases(declared, new Set([...roots, ...namespaces(nodes)]));
  return [...modes.map(n => n.loc.start.line), ...computedContextLines(nodes, n => runners.has(rootOf(n) ?? ''))];
};
