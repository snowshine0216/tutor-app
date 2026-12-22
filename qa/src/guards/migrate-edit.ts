// Text edits at AST positions that add guard metadata; everything else in the file stays byte for byte.
import { isFunction, literal, prop, type N, type Source } from './ast';
import { strings } from './declarations';

export type Edit = { start: number; end: number; text: string };
export type Edited = { edits: Edit[]; problem?: string };

const quoted = (s: string) => `'${s.replace(/[\\']/g, '\\$&').replace(/\n/g, '\\n').replace(/\r/g, '\\r')}'`;
const list = (values: readonly string[]) => `[${values.map(quoted).join(', ')}]`;

const insert = (at: number, text: string): Edit => ({ start: at, end: at, text });
const replace = (node: N, values: readonly string[]): Edit[] => {
  const same = JSON.stringify(strings(node)) === JSON.stringify(values);
  return same ? [] : [{ start: node.start, end: node.end, text: list(values) }];
};

// Adds `name: value, ` before the first property of an object literal.
const first = (object: N, text: string): Edit => (
  object.properties.length ? insert(object.properties[0].start, `${text}, `) : { start: object.start, end: object.end, text: `{ ${text} }` }
);

const metaText = (keys: readonly string[], cases: readonly string[] | undefined) =>
  [`guards: ${list(keys)}`, ...(cases ? [`cases: ${list(cases)}`] : [])].join(', ');

const inMeta = (meta: N, keys: readonly string[], cases: readonly string[] | undefined): Edit[] => {
  const [guards, written] = [prop(meta, 'guards'), prop(meta, 'cases')];
  if (!guards) return [first(meta, metaText(keys, cases))];
  const added = cases && !written ? [insert(guards.end, `, cases: ${list(cases)}`)] : [];
  return [...replace(guards.value, keys), ...(cases && written ? replace(written.value, cases) : []), ...added];
};

// `it(title, fn, 30_000)`: options go second, so the timeout moves into them.
const newOptions = (call: N, source: Source, meta: string): Edit[] => {
  const [title, fn, timeout] = call.arguments;
  const extra = timeout ? `, timeout: ${source.raw(timeout)}` : '';
  const dropped = timeout ? [{ start: fn.end, end: timeout.end, text: '' }] : [];
  return [insert(title.end, `, { meta: { ${meta} }${extra} }`), ...dropped];
};

/** The keys the declaration already carries in a literal options object. */
export const keysOn = (call: N): string[] => {
  const meta = call.arguments[1]?.type === 'ObjectExpression' ? prop(call.arguments[1], 'meta')?.value : undefined;
  const guards = meta?.type === 'ObjectExpression' ? prop(meta, 'guards') : undefined;
  return strings(guards?.value) ?? [];
};

export const testEdits = (call: N, source: Source, keys: readonly string[], cases: readonly string[] | undefined): Edited => {
  const options: N | undefined = call.arguments[1];
  if (!options) return { edits: [], problem: 'the test has no callback' };
  if (options.type === 'ObjectExpression') {
    const meta = prop(options, 'meta')?.value;
    if (!meta) return { edits: [first(options, `meta: { ${metaText(keys, cases)} }`)] };
    return meta.type === 'ObjectExpression' ? { edits: inMeta(meta, keys, cases) } : { edits: [], problem: 'meta is not a literal object' };
  }
  const bare = isFunction(options) || (options.type === 'Identifier' && !isFunction(call.arguments[2]));
  return bare ? { edits: newOptions(call, source, metaText(keys, cases)) } : { edits: [], problem: 'the options are not a literal object' };
};

export const checkEdits = (object: N, keys: readonly string[]): Edit[] => {
  const guards = prop(object, 'guards');
  if (guards) return replace(guards.value, keys);
  return [insert(prop(object, 'id')!.end, `, guards: ${list(keys)}`)];
};

export const checkKeys = (object: N): string[] => strings(prop(object, 'guards')?.value) ?? [];
export const checkId = (object: N): string | undefined => literal(prop(object, 'id')?.value);

export const applyEdits = (text: string, edits: readonly Edit[]): string =>
  [...edits].sort((a, b) => b.start - a.start || b.end - a.end).reduce((s, e) => s.slice(0, e.start) + e.text + s.slice(e.end), text);
