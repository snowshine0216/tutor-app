// Guards on `it` / `test` calls, with the describe path they sit in.
import { assertionReader, type Assertions } from './assertions';
import { chain, isFunction, kids, literal, shape, type N, type Source } from './ast';
import { readOptions, type Declared } from './declarations';
import { declare, found, merge, type Found } from './found';
import { resolver, type Resolve } from './scope';

const TESTS = new Set(['it', 'test']);
const SUITES = new Set(['describe', 'suite']);
const MODIFIERS = new Set(['skip', 'only', 'concurrent', 'sequential', 'fails', 'each', 'for', 'skipIf', 'runIf', 'fixme', 'fail', 'slow', 'todo']);
// `it.each(rows)` itself only builds the function that registers the test.
const FACTORIES = new Set(['each', 'for', 'skipIf', 'runIf']);

export type Title = { text: string; dynamic: boolean };
/** One `it` / `test` call that registers a test, with the describe titles around it. */
export type TestCall = { call: N; suites: readonly Title[] };
type Env = { source: Source; journey: boolean; resolve: Resolve; read: (callback: N) => Assertions };

const registers = (call: N) => !(call.callee.type === 'MemberExpression' && FACTORIES.has(call.callee.property.name));
const isTest = (names: string[]) => TESTS.has(names[0]) && names.slice(1).every((n) => MODIFIERS.has(n));
const isSuite = (names: string[]) => SUITES.has(names[0]) || (TESTS.has(names[0]) && names.includes('describe'));
const parameterized = (names: string[]) => names.includes('each') || names.includes('for');

export const titleOf = (call: N, source: Source): Title => {
  const [arg] = call.arguments;
  const plain = literal(arg);
  return { text: plain ?? (arg ? source.raw(arg) : ''), dynamic: plain === undefined || parameterized(chain(call.callee)) };
};

const callbackOf = (call: N, env: Env): N | undefined => {
  const fn: N | undefined = call.arguments[2];
  if (isFunction(fn)) return fn;
  return fn?.type === 'Identifier' ? env.resolve(fn.name, call) : undefined;
};

const testFaults = (declared: Declared, dynamic: boolean, callback: N | undefined, read: Assertions) => [
  ...(dynamic && !declared.casesWritten ? ['dynamic title without cases'] : []),
  ...(callback ? [] : ['missing callback']),
  ...(callback && !read.assertions.length ? ['the callback has no assertion'] : []),
  ...(read.reassigned ? ['the callback calls a helper that is reassigned'] : []),
];

const testAt = (call: N, suites: readonly Title[], env: Env): Found => {
  const options: N | undefined = call.arguments[1];
  if (options?.type !== 'ObjectExpression') return found();
  const title = titleOf(call, env.source);
  const declared = readOptions(options, title.text, env.journey);
  if (!declared) return found();
  const callback = callbackOf(call, env);
  const read = callback ? env.read(callback) : { assertions: [], reassigned: false };
  const dynamic = title.dynamic || suites.some((s) => s.dynamic);
  const guard = {
    kind: env.journey ? 'journey' as const : 'test' as const, file: env.source.path, line: call.loc.start.line,
    describe: suites.map((s) => s.text), title: title.text, ...(declared.cases ? { cases: declared.cases } : {}), assertions: read.assertions,
    ...(callback ? { body: shape(callback) } : {}),
  };
  const made = declare(declared.keys, guard, { named: declared.named, messages: declared.faults }, testFaults(declared, dynamic, callback, read));
  return { ...made, consumed: declared.consumed };
};

export const testCalls = (node: N, source: Source, suites: readonly Title[] = []): TestCall[] => {
  const names = node.type === 'CallExpression' && registers(node) ? chain(node.callee) : undefined;
  const inner = names && isSuite(names) ? [...suites, titleOf(node, source)] : suites;
  const own = names && isTest(names) ? [{ call: node, suites }] : [];
  return [...own, ...kids(node).flatMap((child) => testCalls(child, source, inner))];
};

export const testGuards = (source: Source): Found => {
  const resolve = resolver(source.program);
  const env: Env = { source, journey: source.path.startsWith('qa/e2e/journeys/'), resolve, read: assertionReader(source, resolve) };
  return merge(testCalls(source.program, source).map(({ call, suites }) => testAt(call, suites, env)));
};
