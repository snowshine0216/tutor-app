// What counts as an assertion (spec section 3): a matcher called on expect()/expect.soft()/expect.poll()/expectTypeOf(),
// expect.fail()/unreachable(), assert or anything imported from node:assert, and a call of a function declared in the same
// file whose body asserts, directly or through another such function. An imported helper is not one.
import { chain, descend, isFunction, kids, type N, type Source } from './ast';

const EXPECT = new Set(['expect', 'expectTypeOf']);
const ASSERT_MODULE = /^(node:)?assert(\/strict)?$/;

type Names = { assert: ReadonlySet<string>; helpers: ReadonlySet<string> };

const isMember = (n: N) => n.type === 'MemberExpression' || n.type === 'OptionalMemberExpression';
const isCall = (n: N) => n.type === 'CallExpression' || n.type === 'OptionalCallExpression';

// The object of a matcher call leads back to an expect(...) call: expect(a).resolves.not.toBe.
const fromExpect = (object: N): boolean => {
  if (isMember(object)) return fromExpect(object.object);
  return isCall(object) && EXPECT.has(chain(object.callee)[0]);
};

const isAssertion = (call: N, names: Names): boolean => {
  const callee: N = call.callee;
  if (callee.type === 'Identifier') return names.assert.has(callee.name) || names.helpers.has(callee.name);
  const [root, next] = chain(callee);
  if (names.assert.has(root)) return true;
  if (root === 'expect' && (next === 'fail' || next === 'unreachable')) return true;
  return isMember(callee) && fromExpect(callee.object);
};

const asserts = (body: N, names: Names) => descend(body).some((n) => isCall(n) && isAssertion(n, names));

const functionsIn = (program: N): [string, N][] => descend(program).flatMap((n): [string, N][] => {
  if (n.type === 'FunctionDeclaration' && n.id) return [[n.id.name, n]];
  return n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && isFunction(n.init) ? [[n.id.name, n.init]] : [];
});

const assertImports = (program: N): string[] => program.body
  .filter((s: N) => s.type === 'ImportDeclaration' && ASSERT_MODULE.test(s.source.value))
  .flatMap((s: N) => s.specifiers.map((sp: N) => sp.local.name));

const grow = (functions: readonly [string, N][], names: Names): Names => {
  const helpers = new Set(functions.filter(([, fn]) => asserts(fn.body, names)).map(([name]) => name));
  return helpers.size === names.helpers.size ? names : grow(functions, { ...names, helpers });
};

// The statement (or arrow expression body) each assertion call sits in; the innermost one wins.
const units = (node: N, unit: N, names: Names): N[] => {
  const statement = /(Statement|VariableDeclaration)$/.test(node.type) && node.type !== 'BlockStatement';
  const here = statement ? node : unit;
  const own = isCall(node) && isAssertion(node, names) ? [here] : [];
  const nested = kids(node).flatMap((child) => units(child, isFunction(node) && child === node.body ? child : here, names));
  return [...own, ...nested];
};

/** Reads a file once; returns the normalized assertion statements of any callback in it. */
export const assertionReader = (source: Source): ((callback: N) => string[]) => {
  const names = grow(functionsIn(source.program), { assert: new Set(['assert', ...assertImports(source.program)]), helpers: new Set() });
  return (callback) => [...new Set(units(callback.body, callback.body, names))].map(source.normal);
};
