// C11: no elapsed wall-clock comparisons in tests (Date.now / performance.now or local aliases subtracted and compared).
import { chain, descend, isFunction, keyName, parseSource, unwrap, type N } from '../guards/ast';
import { testFile, type Check, type Finding, type SourceFile } from './types';

type Env = {
  clockFns: Set<string>;
  timestamps: Set<string>;
  elapsedVars: Set<string>;
  elapsedFns: Set<string>;
};

const MESSAGE = 'use shared/src/test-growth (CPU time), fake timers, or the test timeout instead of elapsed wall-clock time';
const COMPARE_OPS = new Set(['<', '<=', '>', '>=']);

const isRawClockMember = (node: N): boolean => {
  const c = chain(unwrap(node));
  return c.length === 2 && (c[0] === 'Date' || c[0] === 'performance') && c[1] === 'now';
};

const isClockCall = (node: N, env: Env): boolean => {
  const n = unwrap(node);
  if (n.type !== 'CallExpression') return false;
  const callee = unwrap(n.callee);
  return isRawClockMember(callee) || (callee.type === 'Identifier' && env.clockFns.has(callee.name));
};

const returnExprs = (fn: N): N[] => {
  if (fn.type === 'ArrowFunctionExpression' && fn.body.type !== 'BlockStatement') return [fn.body];
  const out: N[] = [];
  const walk = (node: N): void => {
    if (node !== fn && isFunction(node)) return;
    if (node.type === 'ReturnStatement' && node.argument) out.push(node.argument);
    for (const child of descendChildren(node)) walk(child);
  };
  walk(fn.body);
  return out;
};

const descendChildren = (node: N): N[] => {
  const keys = Object.entries(node).filter(([k]) => k !== 'loc' && k !== 'extra' && k !== 'leadingComments' && k !== 'trailingComments' && k !== 'innerComments');
  return keys.flatMap(([, v]) => (Array.isArray(v) ? v : [v])).filter((v): v is N => typeof v === 'object' && v !== null && typeof (v as N).type === 'string');
};

const unwrapAwait = (node: N): N => {
  const n = unwrap(node);
  return n.type === 'AwaitExpression' ? unwrap(n.argument) : n;
};

const isTimestamp = (node: N, env: Env): boolean => {
  const n = unwrapAwait(node);
  return isClockCall(n, env) || (n.type === 'Identifier' && env.timestamps.has(n.name));
};

const isMathCall = (node: N): boolean => {
  const c = chain(unwrap(node));
  return c.length === 2 && c[0] === 'Math';
};

const isElapsedExpr = (node: N, env: Env): boolean => {
  const n = unwrapAwait(node);
  if (n.type === 'Identifier') return env.elapsedVars.has(n.name);
  if (n.type === 'CallExpression') {
    const callee = unwrap(n.callee);
    if (isMathCall(callee)) return n.arguments.some((a: N) => isElapsedExpr(a, env));
    return callee.type === 'Identifier' && env.elapsedFns.has(callee.name);
  }
  if (n.type !== 'BinaryExpression') return false;
  if (n.operator === '-') return isTimestamp(n.left, env) && isTimestamp(n.right, env);
  return (n.operator === '/' || n.operator === '*') && (isElapsedExpr(n.left, env) || isElapsedExpr(n.right, env));
};

const isClockAliasInit = (init: N, env: Env): boolean => {
  const n = unwrap(init);
  if (isRawClockMember(n)) return true;
  if (n.type === 'Identifier') return env.clockFns.has(n.name);
  if (n.type === 'CallExpression' && unwrap(n.callee).type === 'MemberExpression') {
    const m = unwrap(n.callee);
    return m.property?.name === 'bind' && isRawClockMember(m.object);
  }
  return isFunction(n) && returnExprs(n).some((r) => isClockCall(r, env));
};

const addName = (set: Set<string>, name: string | undefined): boolean => {
  if (!name || set.has(name)) return false;
  set.add(name);
  return true;
};

const recordBinding = (name: string, init: N, env: Env): boolean => {
  const c = isClockAliasInit(init, env) && addName(env.clockFns, name);
  const t = isTimestamp(init, env) && addName(env.timestamps, name);
  const e = isElapsedExpr(init, env) && addName(env.elapsedVars, name);
  const ef = isFunction(init) && returnExprs(init).some((r) => isElapsedExpr(r, env)) && addName(env.elapsedFns, name);
  return c || t || e || ef;
};

const recordDestructuredClock = (pattern: N, init: N, env: Env): boolean => {
  if (init.type !== 'Identifier' || (init.name !== 'Date' && init.name !== 'performance')) return false;
  let changed = false;
  for (const p of pattern.properties) {
    if (p.type === 'ObjectProperty' && keyName(p) === 'now' && p.value.type === 'Identifier') {
      if (addName(env.clockFns, p.value.name)) changed = true;
    }
  }
  return changed;
};

const stepNode = (node: N, env: Env): boolean => {
  if (node.type === 'FunctionDeclaration') {
    const rets = returnExprs(node);
    const clockHit = rets.some((r) => isClockCall(r, env)) && addName(env.clockFns, node.id?.name);
    const elapsedHit = rets.some((r) => isElapsedExpr(r, env)) && addName(env.elapsedFns, node.id?.name);
    return clockHit || elapsedHit;
  }
  if (node.type === 'VariableDeclarator' && node.init) {
    const init = unwrap(node.init);
    if (node.id.type === 'Identifier') return recordBinding(node.id.name, init, env);
    if (node.id.type === 'ObjectPattern') return recordDestructuredClock(node.id, init, env);
  }
  if (node.type === 'AssignmentExpression' && node.operator === '=' && node.left.type === 'Identifier') {
    return recordBinding(node.left.name, unwrap(node.right), env);
  }
  return false;
};

const buildEnv = (nodes: readonly N[]): Env => {
  const env: Env = { clockFns: new Set(), timestamps: new Set(), elapsedVars: new Set(), elapsedFns: new Set() };
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of nodes) if (stepNode(node, env)) changed = true;
  }
  return env;
};

const isExpectCall = (node: N): boolean =>
  node.type === 'CallExpression' && chain(node.callee)[0] === 'expect';

const violationLines = (nodes: readonly N[], env: Env): number[] => {
  const lines = new Set<number>();
  for (const node of nodes) {
    const inCompare = node.type === 'BinaryExpression' && COMPARE_OPS.has(node.operator)
      && (isElapsedExpr(node.left, env) || isElapsedExpr(node.right, env));
    const inExpect = isExpectCall(node) && node.arguments.some((a: N) => isElapsedExpr(a, env));
    if (inCompare || inExpect) lines.add(node.loc.start.line);
  }
  return [...lines].sort((a, b) => a - b);
};

const scanFile = (file: SourceFile): Finding[] => {
  try {
    const nodes = descend(parseSource(file).program);
    const env = buildEnv(nodes);
    return violationLines(nodes, env).map((line) => ({ check: 'C11', path: file.path, line, message: MESSAGE }));
  } catch (error) {
    const reason = error instanceof Error ? error.message.split('\n')[0] : 'parse error';
    return [{ check: 'C11', path: file.path, line: 1, message: `cannot parse test file to check elapsed wall-clock comparisons: ${reason}` }];
  }
};

export const clockCheck: Check = {
  id: 'C11',
  title: 'No elapsed wall-clock comparisons in tests (Date.now / performance.now)',
  run: (files) => files.filter((f) => testFile(f.path)).flatMap(scanFile),
};
