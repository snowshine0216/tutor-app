// The few AST reads the guard extractor needs, over @babel/parser (spec D6: never a regular expression over source).
import { parse } from '@babel/parser';
import type { SourceFile } from '../checks/types';

export type N = { type: string; start: number; end: number; loc: { start: { line: number } }; [key: string]: any };
export type Source = { path: string; program: N; comments: readonly { value: string }[]; raw: (n: N) => string; normal: (n: N) => string };

const SKIPPED = new Set(['loc', 'extra', 'leadingComments', 'trailingComments', 'innerComments', 'range']);
const isNode = (v: unknown): v is N => typeof v === 'object' && v !== null && typeof (v as N).type === 'string';
export const kids = (n: N): N[] => Object.entries(n).filter(([k]) => !SKIPPED.has(k)).flatMap(([, v]) => (Array.isArray(v) ? v : [v]).filter(isNode));
export const descend = (n: N): N[] => [n, ...kids(n).flatMap(descend)];

export const isFunction = (n: N | undefined): boolean => !!n && /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n.type);

/** The value of a plain string: a literal, or a template with no substitution. */
export const literal = (n: N | undefined): string | undefined => {
  if (n?.type === 'StringLiteral') return n.value;
  return n?.type === 'TemplateLiteral' && n.expressions.length === 0 ? n.quasis[0].value.cooked : undefined;
};

const WRAPPERS = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'ParenthesizedExpression', 'TSTypeAssertion', 'TSNonNullExpression']);
export const unwrap = (node: N): N => WRAPPERS.has(node.type) ? unwrap(node.expression) : node;

export const keyName = (p: N): string | undefined => (p.computed ? literal(p.key) : p.key?.name ?? p.key?.value);
export const prop = (object: N, name: string): N | undefined =>
  object.properties.find((p: N) => p.type !== 'SpreadElement' && keyName(p) === name);

/** Names along a callee: `it.each(rows)` and `test.describe.serial` read as ['it','each'] and ['test','describe','serial']. */
export const chain = (e: N): string[] => {
  if (e.type === 'Identifier') return [e.name];
  if (e.type === 'MemberExpression' || e.type === 'OptionalMemberExpression') return [...chain(e.object), e.property.name ?? '?'];
  if (e.type === 'CallExpression') return chain(e.callee);
  return e.type === 'TaggedTemplateExpression' ? chain(e.tag) : ['?'];
};

const LAYOUT = new Set([...SKIPPED, 'start', 'end', 'comments']);

/** A function's syntax as text: the same for any layout, comments, quoting or optional punctuation. */
export const shape = ({ async, generator, params, body }: N): string => print({ async, generator, params, body });

/** The same for any syntax; the spacing of a template (a tagged table) does not count either. */
export const print = (syntax: object): string => JSON.stringify(syntax, function (this: { type?: string }, key, value) {
  if (LAYOUT.has(key)) return undefined;
  if (this.type === 'TemplateElement' && key === 'value') return value.raw.replace(/\s+/g, ' ').trim();
  return typeof value === 'bigint' ? String(value) : value;
});

// Tokens without comments, semicolons and trailing commas, so formatting never counts as a changed assertion.
const normalizer = (text: string, tokens: readonly N[]) => (n: N): string => {
  const words = tokens.filter((t) => t.start >= n.start && t.end <= n.end).map((t) => text.slice(t.start, t.end))
    .filter((w) => w !== ';' && !w.startsWith('//') && !w.startsWith('/*'));
  return words.filter((w, i) => !(w === ',' && /^[)\]}]$/.test(words[i + 1] ?? ''))).join(' ');
};

/** Throws when the file cannot be parsed. */
export const parseSource = ({ path, text }: SourceFile): Source => {
  const plugins = path.endsWith('x') ? ['typescript' as const, 'jsx' as const] : ['typescript' as const];
  const ast = parse(text, { sourceType: 'module', tokens: true, plugins });
  return {
    path, program: ast.program as unknown as N,
    comments: (ast.comments ?? []) as unknown as readonly { value: string }[],
    raw: (n) => text.slice(n.start, n.end), normal: normalizer(text, ast.tokens as unknown as N[]),
  };
};
