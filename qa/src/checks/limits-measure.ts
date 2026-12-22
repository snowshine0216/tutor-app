// C10 measurement: parses one TypeScript file and reports every code-limit violation (AGENTS.md: modules < 200 lines,
// functions < 20 lines, nesting <= 3). Pure: text in, measures out. The installed `typescript` 7 package ships no
// synchronous parser API (only an IPC client for its native server), so this uses @babel/parser, as C9 already does.
//  - module-lines: source lines of the file (a trailing newline does not count).
//  - function-lines: source lines from the first to the last line of a function's body (arrow expression bodies included).
//    Containers may have up to 20 own lines after excluding nested test callbacks.
//  - nesting: the deepest chain of if / for / while / do / switch / try statements and callbacks (a function expression or
//    arrow passed as a call or JSX argument) inside one unit. An `else if` is not a new level. A unit is a function
//    declaration, method, named arrow, exempt test callback or the module's top level; a named nested function is its own unit.
import { parse } from '@babel/parser';

export type Kind = 'module-lines' | 'function-lines' | 'nesting';
export type Measure = { path: string; symbol: string; kind: Kind; value: number; line: number; ownLines?: true };
export const LIMIT: Record<Kind, number> = { 'module-lines': 200, 'function-lines': 20, nesting: 4 };

type N = { type: string; start: number; end: number; loc: { start: { line: number }; end: { line: number } }; [key: string]: any };
type Env = { text: string; path: string; exemptable: boolean; scope: string };
type Walk = { measures: Measure[]; depth: number };

const TEST_ROOTS = new Set(['it', 'test', 'describe', 'suite', 'beforeEach', 'afterEach', 'beforeAll', 'afterAll']);
const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression', 'ObjectMethod', 'ClassMethod', 'ClassPrivateMethod']);
const BLOCKS = new Set(['ForStatement', 'ForInStatement', 'ForOfStatement', 'WhileStatement', 'DoWhileStatement', 'SwitchStatement', 'TryStatement']);
const PROPERTIES = new Set(['ObjectProperty', 'ClassProperty', 'ClassPrivateProperty']);
const SKIPPED_KEYS = new Set(['loc', 'extra', 'leadingComments', 'trailingComments', 'innerComments', 'range']);

export const isSpecFile = (path: string) => /\.(test|spec)\.tsx?$/.test(path) || path.startsWith('qa/e2e/journeys/');

const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/ :: /g, ' : ');
const spanLines = (n: N) => n.loc.end.line - n.loc.start.line + 1;
const isNode = (v: unknown): v is N => typeof v === 'object' && v !== null && typeof (v as N).type === 'string';
const childrenOf = (n: N): N[] => Object.entries(n).filter(([k]) => !SKIPPED_KEYS.has(k)).flatMap(([, v]) => (Array.isArray(v) ? v : [v]).filter(isNode));

const isElseIf = (n: N, parent: N | undefined) => n.type === 'IfStatement' && parent?.type === 'IfStatement' && parent.alternate === n;
const isBlockStatement = (n: N, parent: N | undefined) => (n.type === 'IfStatement' && !isElseIf(n, parent)) || BLOCKS.has(n.type);
const isCall = (n: N | undefined) => n?.type === 'CallExpression' || n?.type === 'OptionalCallExpression' || n?.type === 'NewExpression';
const isCallback = (fn: N, parent: N | undefined) => (fn.type === 'FunctionExpression' || fn.type === 'ArrowFunctionExpression') && (isCall(parent) || parent?.type === 'JSXExpressionContainer');

const rootIdentifier = (e: N): string | undefined => {
  if (e.type === 'Identifier') return e.name;
  if (e.type === 'MemberExpression' || e.type === 'OptionalMemberExpression') return rootIdentifier(e.object);
  return isCall(e) ? rootIdentifier(e.callee) : undefined;
};
const isTestRoot = (e: N) => TEST_ROOTS.has(rootIdentifier(e) ?? '');
const isStep = (callee: N) => callee.type === 'MemberExpression' && callee.property?.name === 'step'; // test.step bodies are scenario code, not a test wrapper
const isTestCallback = (fn: N, parent: N | undefined) => parent?.type === 'CallExpression' && parent.arguments.includes(fn) && isTestRoot(parent.callee) && !isStep(parent.callee);

// Names along a callee chain: `test.describe.serial` and `describe.each([1])` both include `describe`.
const chainNames = (e: N): string[] => {
  if (e.type === 'Identifier') return [e.name];
  if (e.type === 'MemberExpression' || e.type === 'OptionalMemberExpression') return [...chainNames(e.object), ...(e.property?.name ? [e.property.name] : [])];
  return isCall(e) ? chainNames(e.callee) : [];
};
const isContainer = (fn: N, parent: N | undefined) => isTestCallback(fn, parent) && chainNames((parent as N).callee).some((n) => n === 'describe' || n === 'suite');

// Ignore the registration wrapper only where it shares a line with its callback.
// An independent statement or expression beside the registration still belongs to the suite.
const testRanges = (node: N, text: string, parent?: N): N[] => {
  if (node.type === 'CallExpression' && isTestRoot(node.callee)) {
    const names = chainNames(node.callee);
    const test = ['it', 'test'].includes(names[0]) && !names.some(n => /^(before|after)(All|Each)$/.test(n));
    const callback = node.arguments.find((a: N) => FUNCTIONS.has(a.type) && isTestCallback(a, node) && !isContainer(a, node));
    if (test && callback) return [callbackRange(callback, text, parent)];
  }
  return childrenOf(node).flatMap(child => testRanges(child, text, node));
};

const callbackRange = (fn: N, text: string, statement?: N): N => {
  if (statement?.type !== 'ExpressionStatement') return fn;
  const start = Math.max(statement.start, text.lastIndexOf('\n', fn.start) + 1);
  const end = statement.loc.end.line === fn.loc.end.line ? statement.end : fn.end;
  return { ...fn, start, end };
};

const suiteSize = (fn: N, text: string) => {
  const source = text.slice(fn.start, fn.end);
  const masked = testRanges(fn.body, text).reverse().reduce((s, n) =>
    s.slice(0, n.start - fn.start) + Array(spanLines(n)).fill('\0').join('\n') + s.slice(n.end - fn.start), source);
  return masked.split('\n').filter(line => !line.includes('\0') || line.replaceAll('\0', '').trim()).length;
};

const keyName = (key: N, text: string): string => (key.type === 'Identifier' ? key.name : text.slice(key.start, key.end));

const calleeLabel = (call: N, text: string) => {
  const title = call.arguments?.[0];
  const label = text.slice(call.callee.start, call.callee.end).slice(0, 40);
  return title?.type === 'StringLiteral' && isTestRoot(call.callee) ? `${label}(${JSON.stringify(title.value)})` : label;
};

const nameOf = (fn: N, parent: N | undefined, text: string): string => {
  if (fn.id) return fn.id.name;
  if (fn.key) return keyName(fn.key, text);
  if (parent?.type === 'VariableDeclarator' && parent.id?.type === 'Identifier') return parent.id.name;
  if (parent?.key && PROPERTIES.has(parent.type)) return keyName(parent.key, text);
  if (isCall(parent)) return `${calleeLabel(parent as N, text)}#cb`;
  return parent?.type === 'JSXExpressionContainer' ? '(jsx callback)' : '(anonymous)';
};

const join = (scope: string, name: string) => clean(scope ? `${scope} > ${name}` : name);
const merge = (walks: Walk[], depth: number): Walk => ({ measures: walks.flatMap((w) => w.measures), depth: Math.max(depth, ...walks.map((w) => w.depth)) });
const measure = (env: Env, kind: Kind, symbol: string, value: number, line: number): Measure[] =>
  [{ path: env.path, symbol, kind, value, line }];

const visitChildren = (node: N, env: Env, depth: number): Walk => merge(childrenOf(node).map((c) => visit(c, node, env, depth)), depth);

const visitFn = (fn: N, parent: N | undefined, env: Env, depth: number): Walk => {
  const symbol = join(env.scope, nameOf(fn, parent, env.text));
  const testUnit = env.exemptable && isTestCallback(fn, parent);
  const container = env.exemptable && isContainer(fn, parent);
  const line = fn.loc.start.line;
  const size = container ? suiteSize(fn, env.text) : spanLines(fn.body);
  const lines = measure(env, 'function-lines', symbol, size, line);
  const own = container ? lines.map(m => ({ ...m, ownLines: true as const })) : lines;
  const inner = { ...env, scope: symbol };
  if (isCallback(fn, parent) && !testUnit) {
    const body = visitChildren(fn, inner, depth + 1);
    return { measures: [...own, ...body.measures], depth: body.depth };
  }
  const unit = visitChildren(fn, inner, 0);
  return { measures: [...own, ...measure(env, 'nesting', symbol, unit.depth, line), ...unit.measures], depth };
};

const visit = (node: N, parent: N | undefined, env: Env, depth: number): Walk => {
  if (FUNCTIONS.has(node.type)) return visitFn(node, parent, env, depth);
  const owner = ['ClassDeclaration', 'ClassExpression', 'ObjectExpression'].includes(node.type);
  const scope = owner ? join(env.scope, nameOf(node, parent, env.text)) : env.scope;
  return visitChildren(node, { ...env, scope }, depth + (isBlockStatement(node, parent) ? 1 : 0));
};

const withOrdinals = (all: Measure[]): Measure[] => {
  const seen = new Map<string, number>();
  return [...all].sort((a, b) => a.line - b.line).map((m) => {
    const key = `${m.kind}|${m.symbol}`;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return n > 1 ? { ...m, symbol: `${m.symbol} #${n}` } : m;
  });
};

const parseFile = (path: string, text: string): N =>
  parse(text, { sourceType: 'module', errorRecovery: true, plugins: path.endsWith('x') ? ['typescript', 'jsx'] : ['typescript'] }).program as unknown as N;

export const measureFile = (path: string, text: string): Measure[] => {
  const env: Env = { text, path, exemptable: isSpecFile(path), scope: '' };
  const top = visitChildren(parseFile(path, text), env, 0);
  const lines = text.replace(/\n$/, '').split('\n').length;
  return withOrdinals([...measure(env, 'module-lines', '(module)', lines, 1), ...measure(env, 'nesting', '(module)', top.depth, 1), ...top.measures])
    .filter(m => m.ownLines ? m.value > 20 : m.value >= LIMIT[m.kind]);
};
