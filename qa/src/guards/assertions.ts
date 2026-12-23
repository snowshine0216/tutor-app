// What counts as an assertion (spec section 3): a matcher called on expect()/expect.soft()/expect.poll()/expectTypeOf(),
// expect.fail()/unreachable(), assert or anything imported from node:assert, and a call of a function declared in the same
// file whose body asserts, directly or through another such function. An imported helper is not one.
import { chain, descend, isFunction, type N, type Source } from './ast';
import { isAssertFunction, isCall, isMatcherCall } from './matchers';
import { reachable } from './reach';
import type { Resolve } from './scope';

const ASSERT_MODULE = /^(node:)?assert(\/strict)?$/;

type Names = {
  assert: ReadonlySet<string>; imported: ReadonlySet<string>; helpers: ReadonlySet<N>; resolve: Resolve; live: (node: N) => N[];
};

const isAssertName = (name: string, at: N, names: Names) =>
  names.assert.has(name) && !(names.imported.has(name) && names.resolve.shadowed(name, at));

// expect.fail(), expect.unreachable(), expect.assert(x) and assert.<function>().
const isDirect = (path: readonly string[], call: N, names: Names): boolean => {
  const [root, next] = path;
  const last = path[path.length - 1];
  if (root === 'expect') return (path.length === 2 && ['fail', 'unreachable', 'assert'].includes(next)) || (next === 'assert' && isAssertFunction(last));
  return isAssertName(root, call, names) && path.length > 1 && isAssertFunction(last);
};

const isAssertion = (call: N, names: Names): boolean => {
  const callee: N = call.callee;
  if (callee.type === 'Identifier') {
    const local = names.resolve(callee.name, call);
    return local ? names.helpers.has(local) : isAssertName(callee.name, call, names);
  }
  return isDirect(chain(callee), call, names) || isMatcherCall(callee, (name, at) => !!names.resolve(name, at));
};

const reached = (node: N, names: Names): N[] => [node, ...names.live(node).flatMap((child) => reached(child, names))];
const asserts = (body: N, names: Names) => reached(body, names).some((n) => isCall(n) && isAssertion(n, names));

const functionsIn = (program: N): N[] => descend(program).filter((n) => isFunction(n) && !n.generator);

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
  const nested = names.live(node).flatMap((child) => units(child, isFunction(node) && child === node.body ? child : here, names));
  return [...own, ...nested];
};

export type Assertions = { assertions: string[]; reassigned: boolean };

/** Reads a file once; returns the normalized assertion statements of any callback in it. */
export const assertionReader = (source: Source, resolve: Resolve): ((callback: N) => Assertions) => {
  const imported = new Set(assertImports(source.program));
  const functions = functionsIn(source.program);
  const assert = new Set(['assert', ...imported]);
  const names = grow(functions, { assert, imported, helpers: new Set(), resolve, live: reachable(source.program, resolve) });
  const tainted = taint(functions, names, new Set());
  return (callback) => ({
    assertions: callback.generator ? [] : [...new Set(units(callback.body, callback.body, names))].map(source.normal),
    reassigned: reaches(callback.body, names, tainted),
  });
};
