// What counts as an assertion (spec section 3): a matcher called on expect()/expect.soft()/expect.poll()/expectTypeOf(),
// expect.fail()/unreachable(), assert or anything imported from node:assert, and a call of a function declared in the same
// file whose body asserts, directly or through another such function. An imported helper is not one.
import { chain, descend, isFunction, kids, type N, type Source } from './ast';
import type { Resolve } from './scope';

const EXPECT = new Set(['expect', 'expectTypeOf']);
const ASSERT_MODULE = /^(node:)?assert(\/strict)?$/;

type Names = { assert: ReadonlySet<string>; imported: ReadonlySet<string>; helpers: ReadonlySet<N>; resolve: Resolve };

const isAssertName = (name: string, at: N, names: Names) =>
  names.assert.has(name) && !(names.imported.has(name) && names.resolve.shadowed(name, at));

const isMember = (n: N) => n.type === 'MemberExpression' || n.type === 'OptionalMemberExpression';
const isCall = (n: N) => n.type === 'CallExpression' || n.type === 'OptionalCallExpression';

// The object of a matcher call leads back to an expect(...) call: expect(a).resolves.not.toBe.
const fromExpect = (object: N): boolean => {
  if (isMember(object)) return fromExpect(object.object);
  return isCall(object) && EXPECT.has(chain(object.callee)[0]);
};

// A function this file declares under an `expect` name is not the matcher.
const localExpect = (object: N, names: Names): boolean => descend(object)
  .some((n) => isCall(n) && n.callee.type === 'Identifier' && EXPECT.has(n.callee.name) && !!names.resolve(n.callee.name, n));

const isAssertion = (call: N, names: Names): boolean => {
  const callee: N = call.callee;
  if (callee.type === 'Identifier') {
    const local = names.resolve(callee.name, call);
    return local ? names.helpers.has(local) : isAssertName(callee.name, call, names);
  }
  const [root, next] = chain(callee);
  if (isAssertName(root, call, names)) return true;
  if (root === 'expect' && (next === 'fail' || next === 'unreachable')) return true;
  return isMember(callee) && fromExpect(callee.object) && !localExpect(callee.object, names);
};

const asserts = (body: N, names: Names) => descend(body).some((n) => isCall(n) && isAssertion(n, names));

const functionsIn = (program: N): N[] => descend(program).filter(isFunction);

const assertImports = (program: N): string[] => program.body
  .filter((s: N) => s.type === 'ImportDeclaration' && ASSERT_MODULE.test(s.source.value))
  .flatMap((s: N) => s.specifiers.map((sp: N) => sp.local.name));

const grow = (functions: readonly N[], names: Names): Names => {
  const helpers = new Set(functions.filter((fn) => asserts(fn.body, names)));
  return helpers.size === names.helpers.size ? names : grow(functions, { ...names, helpers });
};

// A call whose target was written again: a helper that asserted may not be the one that runs.
const unreadable = (call: N, names: Names, tainted: ReadonlySet<N>): boolean => {
  if (call.callee.type !== 'Identifier') return false;
  const local = names.resolve(call.callee.name, call);
  return local ? tainted.has(local) : names.resolve.reassigned(call.callee.name, call).some((fn) => names.helpers.has(fn));
};

const reaches = (body: N, names: Names, tainted: ReadonlySet<N>) => descend(body).some((n) => isCall(n) && unreadable(n, names, tainted));

const taint = (functions: readonly N[], names: Names, known: ReadonlySet<N>): ReadonlySet<N> => {
  const next = new Set(functions.filter((fn) => reaches(fn.body, names, known)));
  return next.size === known.size ? known : taint(functions, names, next);
};

// The statement (or arrow expression body) each assertion call sits in; the innermost one wins.
const units = (node: N, unit: N, names: Names): N[] => {
  const statement = /(Statement|VariableDeclaration)$/.test(node.type) && node.type !== 'BlockStatement';
  const here = statement ? node : unit;
  const own = isCall(node) && isAssertion(node, names) ? [here] : [];
  const nested = kids(node).flatMap((child) => units(child, isFunction(node) && child === node.body ? child : here, names));
  return [...own, ...nested];
};

export type Assertions = { assertions: string[]; reassigned: boolean };

/** Reads a file once; returns the normalized assertion statements of any callback in it. */
export const assertionReader = (source: Source, resolve: Resolve): ((callback: N) => Assertions) => {
  const imported = new Set(assertImports(source.program));
  const functions = functionsIn(source.program);
  const names = grow(functions, { assert: new Set(['assert', ...imported]), imported, helpers: new Set(), resolve });
  const tainted = taint(functions, names, new Set());
  return (callback) => ({
    assertions: [...new Set(units(callback.body, callback.body, names))].map(source.normal),
    reassigned: reaches(callback.body, names, tainted),
  });
};
