// Guards on `it` / `test` calls, with the describe path they sit in.
import { assertionReader, type Assertions } from './assertions';
import { chain, descend, isFunction, literal, prop, shape, type N, type Source } from './ast';
import { readOptions, type Declared } from './declarations';
import { helpersOf, rowsOf } from './depends';
import { declare, found, merge, type Found } from './found';
import { resolver, type Resolve } from './scope';
import { suitesAround } from './suites';

const TESTS = new Set(['it', 'test']);
const SUITES = new Set(['describe', 'suite']);
const MODIFIERS = new Set(['skip', 'only', 'concurrent', 'sequential', 'fails', 'each', 'for', 'skipIf', 'runIf', 'fixme', 'fail', 'slow', 'todo']);
// `it.each(rows)` itself only builds the function that registers the test.
const FACTORIES = new Set(['each', 'for', 'skipIf', 'runIf']);

export type Title = { text: string; dynamic: boolean };
/** One `it` / `test` call that registers a test, with the describe titles around it. */
export type TestCall = { call: N; suites: readonly Title[]; around: readonly N[]; unread: boolean; inverted: boolean };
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

// `it.fails`, `{ fails: true }` and Playwright's `test.fail()` pass when the assertion does not.
const invertedCall = (call: N) => chain(call.callee).some((n) => n === 'fails' || n === 'fail');
const invertedOption = (call: N) => call.arguments.some((a: N) => a.type === 'ObjectExpression'
  && !!prop(a, 'fails') && prop(a, 'fails')!.value?.value !== false);
const failsInside = (callback: N) => descend(callback).some((n) => n.type === 'CallExpression' && chain(n.callee).join('.') === 'test.fail');

const testFaults = (declared: Declared, dynamic: boolean, callback: N | undefined, read: Assertions) => [
  ...(dynamic && !declared.casesWritten ? ['dynamic title without cases'] : []),
  ...(callback ? [] : ['missing callback']),
  ...(callback && !read.assertions.length ? ['the callback has no assertion'] : []),
  ...(read.reassigned ? ['the callback calls a helper that is reassigned'] : []),
];

const pathFaults = ({ unread, inverted }: TestCall, callback: N | undefined) => [
  ...(unread ? ['the suites around this test cannot be read (its function is not passed to exactly one describe)'] : []),
  ...(inverted || (callback && failsInside(callback)) ? ['an inverted test (fails) proves nothing'] : []),
];

const leansOn = ({ call, around }: TestCall, callback: N | undefined, resolve: Resolve) => {
  const [helpers, rows] = [callback ? helpersOf(callback, resolve) : '', rowsOf([call, ...around], resolve)];
  return { ...(helpers ? { helpers } : {}), ...(rows ? { rows } : {}) };
};

const testAt = (test: TestCall, env: Env): Found => {
  const { call, suites, unread } = test;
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
    ...(callback ? { body: shape(callback) } : {}), ...leansOn(test, callback, env.resolve),
  };
  const perKey = [...testFaults(declared, dynamic, callback, read), ...pathFaults(test, callback)];
  const made = declare(declared.keys, guard, { named: declared.named, messages: declared.faults }, perKey);
  return { ...made, guards: unread ? [] : made.guards, consumed: declared.consumed };
};

const isSuiteCall = (call: N) => registers(call) && isSuite(chain(call.callee));

/** In source order, which is the order `descend` visits. */
export const testCalls = (program: N, source: Source): TestCall[] => {
  const around = suitesAround(program, isSuiteCall);
  return descend(program).filter((n) => n.type === 'CallExpression' && registers(n) && isTest(chain(n.callee))).map((call) => {
    const { suites, unread } = around(call);
    const inverted = [call, ...suites].some(invertedOption) || invertedCall(call);
    return { call, suites: suites.map((s) => titleOf(s, source)), around: suites, unread, inverted };
  });
};

export const testGuards = (source: Source): Found => {
  const resolve = resolver(source.program);
  const env: Env = { source, journey: source.path.startsWith('qa/e2e/journeys/'), resolve, read: assertionReader(source, resolve) };
  return merge(testCalls(source.program, source).map((test) => testAt(test, env)));
};
