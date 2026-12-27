// A skipped or focused test found by its shape. The name of the test function does not matter, so no alias can hide it.
import { descend, isFunction, keyName, literal, unwrap, type N } from '../guards/ast';

const RUN_MODES: ReadonlySet<string> = new Set(['only', 'skip', 'skipIf', 'runIf', 'todo', 'fixme', 'fails']);
const OPTION_FLAGS: ReadonlySet<string> = new Set(['only', 'skip', 'todo', 'fails']);
const isCall = (n: N) => n.type === 'CallExpression' || n.type === 'OptionalCallExpression';
const isMember = (n: N) => n.type === 'MemberExpression' || n.type === 'OptionalMemberExpression';

/** `t.skip`, and what is made from it: `t.skip.call`, `x.only.each(rows)`. */
const takesMode = (node: N | null | undefined): boolean => {
  const n = node && unwrap(node);
  if (!n || !(isMember(n) || isCall(n))) return false;
  if (isCall(n)) return takesMode(n.callee);
  return RUN_MODES.has((n.computed ? literal(n.property) : n.property.name) ?? '') || takesMode(n.object);
};

const localOf = (value: N): string | undefined => value.type === 'AssignmentPattern' ? localOf(value.left) : value.name;

/** Names that hold a mode: `const stop = t.skip`, `({ skip: stop }) => …` and `stop = t.skip`. */
const modeNames = (nodes: readonly N[]): ReadonlySet<string | undefined> => new Set(nodes.flatMap(n => {
  if (n.type === 'ObjectPattern') return n.properties.filter((p: N) => p.type === 'ObjectProperty' && RUN_MODES.has(keyName(p) ?? '')).map((p: N) => localOf(p.value));
  if (n.type === 'VariableDeclarator' && takesMode(n.init)) return [n.id.name];
  return n.type === 'AssignmentExpression' && takesMode(n.right) ? [n.left.name] : [];
}));

const isOff = (value: N | undefined) => !!value && unwrap(value).type === 'BooleanLiteral' && unwrap(value).value === false;

export const optionFlagLines = (expr: N): number[] => {
  const node = unwrap(expr);
  if (node.type !== 'ObjectExpression') return [];
  return node.properties.flatMap((entry: N) => {
    if (entry.type === 'SpreadElement') return optionFlagLines(entry.argument);
    return OPTION_FLAGS.has(keyName(entry) ?? '') && !isOff(entry.value) ? [entry.loc.start.line] : [];
  });
};

const objectsByName = (nodes: readonly N[]): ReadonlyMap<string, N> => new Map(nodes
  .filter(n => n.type === 'VariableDeclarator' && n.init && unwrap(n.init).type === 'ObjectExpression').map(n => [n.id.name, n.init]));

/** `anything('title', { only: true }, () => {})` registers a test, whatever `anything` is. */
const registrationLines = (call: N, objects: ReadonlyMap<string, N>): number[] => {
  const args: N[] = call.arguments;
  if (!args.some(arg => isFunction(unwrap(arg)) || (arg.type === 'Identifier' && !objects.has(arg.name)))) return [];
  return args.slice(1).flatMap(arg => optionFlagLines(objects.get(arg.name) ?? arg));
};

export const modeShapeLines = (program: N): number[] => {
  const nodes = descend(program);
  const names = modeNames(nodes);
  const objects = objectsByName(nodes);
  return nodes.filter(isCall).flatMap(call => {
    const callee = unwrap(call.callee);
    const runsMode = takesMode(callee) || (callee.type === 'Identifier' && names.has(callee.name));
    return runsMode ? [call.loc.start.line] : registrationLines(call, objects);
  });
};
