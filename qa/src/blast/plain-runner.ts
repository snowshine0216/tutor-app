// Whether a test file calls the test functions by their own names. If not, the level cannot be proved and the change is Large.
import { descend, isFunction, keyName, literal, parseSource, unwrap, type N } from '../guards/ast';

const ROOTS: ReadonlySet<string> = new Set(['it', 'test', 'describe', 'suite', 'bench']);
const RUNNERS: ReadonlySet<string> = new Set(['vitest', '@playwright/test', 'node:test', 'bun:test']);
const isMember = (n: N) => n.type === 'MemberExpression' || n.type === 'OptionalMemberExpression';

const isRunner = (node: N | undefined) => !!node && RUNNERS.has(literal(node) ?? '');

const renamedTestFunction = ({ imported, local }: N) => {
  const name = imported.name ?? imported.value;
  return (ROOTS.has(name) || name === 'expect') && local.name !== name;
};
/** Also from a helper file: it can hand on the runner's own functions. */
const renamedImport = (n: N): boolean => n.type === 'ImportDeclaration' &&
  n.specifiers.some((s: N) => s.type === 'ImportSpecifier' ? renamedTestFunction(s) : isRunner(n.source));

/** `await import('vitest')`, `require('vitest')`, `vi.importActual('vitest')` hand over the whole runner under a new name. */
const loadedRunner = (n: N): boolean => (n.type === 'ImportExpression' && isRunner(n.source)) ||
  (n.type === 'CallExpression' && isRunner(n.arguments[0]));

/** The identifier a call starts with: `it` in it('a', …), it.each(rows)('a', …) and (it as any)('a', …). */
const rootNode = (node: N): N | undefined => {
  const n = unwrap(node);
  if (n.type === 'Identifier') return n;
  if (isMember(n)) return rootNode(n.object);
  if (n.type === 'CallExpression' || n.type === 'OptionalCallExpression') return rootNode(n.callee);
  return n.type === 'TaggedTemplateExpression' ? rootNode(n.tag) : undefined;
};

/** Names that are not a use of the function: `x.test(…)`, `{ test: 1 }`, an import or a declared parameter's key. */
const nameOnly = (n: N): N[] => {
  if (isMember(n) && !n.computed) return [n.property];
  if ((n.type === 'ObjectProperty' || n.type === 'ObjectMethod') && !n.computed && !n.shorthand) return [n.key];
  return n.type === 'ImportSpecifier' ? [n.imported, n.local] : [];
};

/** `items.map((it) => it.id)`: inside this function the name is only its own parameter. */
const ownParameter = (n: N): N[] => {
  const names = isFunction(n) ? n.params.filter((p: N) => p.type === 'Identifier' && ROOTS.has(p.name)).map((p: N) => p.name) : [];
  return names.length ? descend(n).filter(m => m.type === 'Identifier' && names.includes(m.name)) : [];
};

export const usesPlainRunner = (path: string, text: string): boolean => {
  const nodes = descend(parseSource({ path, text }).program);
  if (nodes.some(n => renamedImport(n) || loadedRunner(n))) return false;
  const called = nodes.filter(n => /^(?:Optional)?CallExpression$/.test(n.type)).map(n => rootNode(n.callee));
  const fine = new Set([...called, ...nodes.flatMap(nameOnly), ...nodes.flatMap(ownParameter)].map(n => n?.start));
  return nodes.every(n => n.type !== 'Identifier' || !ROOTS.has(n.name) || fine.has(n.start));
};
