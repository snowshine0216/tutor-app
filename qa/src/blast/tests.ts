import { chain, descend, keyName, literal, parseSource, print, prop, unwrap, type N, type Source } from '../guards/ast';
import { extract } from '../guards/extract';
import { testCalls, titleOf } from '../guards/extract-tests';
import type { Change, Finding } from './level';

const FORBIDDEN_MODIFIERS = new Set(['only', 'skip', 'skipIf', 'runIf', 'todo', 'fixme', 'fail', 'fails']);
const FORBIDDEN_OPTIONS = ['only', 'skip', 'todo', 'fails'];
const DIRECTIVE = /@(?:ts-nocheck|ts-expect-error|ts-ignore|vitest-environment)\b[^\n*]*/g;

const isPlainProperty = (entry: N) =>
  entry.type === 'ObjectProperty' && (!entry.computed || literal(entry.key) !== undefined);

const isForbiddenFlag = (options: N) => options.properties.some((entry: N) => {
  const key = keyName(entry);
  return !!key && FORBIDDEN_OPTIONS.includes(key) &&
    !(entry.value?.type === 'BooleanLiteral' && entry.value.value === false);
});

const isUnprovableOption = (arg: N, index: number, total: number): boolean => {
  if (arg.type === 'ArrowFunctionExpression' || arg.type === 'FunctionExpression' || arg.type === 'NumericLiteral') return false;
  if (arg.type === 'ObjectExpression') return !arg.properties.every(isPlainProperty) || isForbiddenFlag(arg);
  return unwrap(arg) !== arg || (index === 0 && total >= 3);
};

const hasForbiddenMode = ({ call, around }: ReturnType<typeof testCalls>[number]) =>
  [...around, call].some(node => chain(node.callee).some(name => FORBIDDEN_MODIFIERS.has(name)) ||
    node.arguments.slice(1).some((arg: N, index: number) => isUnprovableOption(arg, index, node.arguments.length)));

const directives = (source: Source) => JSON.stringify(source.comments.flatMap(c => c.value.match(DIRECTIVE) ?? []));

const testMode = (call: N, suites: readonly N[], inverted: boolean) => JSON.stringify([inverted, ...[...suites, call].map(n => {
  const options = n.arguments[1];
  const flags = options?.type === 'ObjectExpression' ? ['skip', 'only', 'todo', 'fails'].map(key => {
    const setting = prop(options, key);
    return setting ? print(setting.value) : '';
  }) : [];
  return [chain(n.callee), flags];
})]);

const inspect = (path: string, text = '') => {
  const source = parseSource({ path, text });
  const calls = testCalls(source.program, source);
  const tests = calls.map(({ call, suites, around, unread, inverted }) => ({
    identity: JSON.stringify([...suites.map(s => s.text), titleOf(call, source).text]),
    dynamic: unread || suites.some(s => s.dynamic) || titleOf(call, source).dynamic,
    body: print(call), mode: testMode(call, around, inverted),
  }));
  // Replace registered calls by empty statements, then remove those statements, leaving fixture/helper syntax.
  const scrubbed = calls.reduceRight((code, { call }) => code.slice(0, call.start) + ';' + code.slice(call.end), text);
  const program = parseSource({ path, text: scrubbed }).program;
  const context = JSON.stringify(JSON.parse(print(program), (_key, value) =>
    Array.isArray(value) ? value.filter(node => node?.type !== 'EmptyStatement') : value));
  return { tests, context, directives: directives(source), forbidden: calls.some(hasForbiddenMode) };
};

const existingTests = (change: Change): Finding[] => {
  const before = inspect(change.path, change.before);
  const after = inspect(change.path, change.after);
  if (after.forbidden) return [{ level: 'Large', reason: 'test uses focused or skipped execution mode' }];
  const matched = before.tests.map(test => after.tests.filter(row => row.identity === test.identity));
  if (matched.some(rows => rows.length !== 1) || before.tests.some((t, i) => t.mode !== matched[i][0]?.mode)) {
    return [{ level: 'Large', reason: 'test removed, renamed, duplicated or changed execution mode' }];
  }
  const contextChanged = before.context !== after.context || before.directives !== after.directives;
  const changed = contextChanged || before.tests.some((t, i) => t.body !== matched[i][0]?.body);
  if (changed && before.tests.some(t => t.dynamic)) return [{ level: 'Large', reason: 'existing dynamic test identity cannot be established' }];
  return changed ? [{ level: 'Medium', reason: 'existing test or its setup changed' }] : [];
};

const guardProblems = ({ path, before, after }: Change): Finding[] => {
  if (![before, after].some(text => text?.includes('guard'))) return [];
  const [old, next] = [before, after].map(text => extract(text === undefined ? [] : [{ path, text }]));
  const identity = (g: typeof old.guards[number]) => JSON.stringify([g.key, g.file, g.describe, g.title, g.cases]);
  const identities = new Set(next.guards.map(identity));
  return old.problems.length || next.problems.length || old.guards.some(g => !identities.has(identity(g)))
    ? [{ level: 'Large', reason: 'guard removed, moved, renamed or unreadable' }] : [];
};

export const testFindings = (change: Change, test: boolean): Finding[] => {
  try {
    const removed = test && change.before !== undefined && change.after === undefined;
    if (removed) return [{ level: 'Large', reason: 'test file deleted or renamed' }];
    if (test && change.before === undefined && inspect(change.path, change.after).forbidden) {
      return [{ level: 'Large', reason: 'test uses focused or skipped execution mode' }];
    }
    if (!test && change.after !== undefined) parseSource({ path: change.path, text: change.after });
    return [...guardProblems(change), ...(test && change.before !== undefined ? existingTests(change) : [])];
  } catch {
    return [{ level: 'Large', reason: 'test or guard could not be parsed' }];
  }
};

// Common test filenames outside the product exemption still need the Large removal/rename rule.
export const testFile = (path: string) => /(?:^|\/)(?:[^/]+\.)?(?:test|spec)\.[cm]?[jt]sx?$/.test(path);
export const hasUnsupportedTestRegistration = (path: string, text: string): boolean =>
  descend(parseSource({ path, text }).program).some(node => node.type === 'ImportSpecifier' &&
    ['it', 'test', 'describe', 'suite', 'expect'].includes(node.imported.name) && node.imported.name !== node.local.name);
