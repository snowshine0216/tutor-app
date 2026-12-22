// Reads a copy of changes.ts from its text, by AST like every declaration (D6), so the base's copy is never imported.
import { literal, parseSource, prop, type N } from './ast';
import type { Change } from './changes';

export const CHANGES_PATH = 'qa/src/guards/changes.ts';
export type ChangeList = { changes: Change[]; problems: string[] };

const unreadable: ChangeList = { changes: [], problems: [`${CHANGES_PATH}: CHANGES must be a literal array of { from, to, reason, decision }`] };

const entryOf = (node: N | null): Change | undefined => {
  if (node?.type !== 'ObjectExpression') return undefined;
  const value = (name: string): N | undefined => prop(node, name)?.value;
  const [from, to, reason, decision] = ['from', 'to', 'reason', 'decision'].map((name) => literal(value(name)));
  const target = value('to')?.type === 'NullLiteral' ? null : to;
  if (from === undefined || target === undefined || reason === undefined || decision === undefined) return undefined;
  return { from, to: target, reason, decision };
};

// Only the module's own exported constant: an inner or reassignable `CHANGES` is not the list.
const listIn = (program: N): N | undefined => program.body
  .flatMap((s: N) => (s.type === 'ExportNamedDeclaration' && s.declaration?.kind === 'const' ? s.declaration.declarations : []))
  .find((d: N) => d.id.name === 'CHANGES')?.init;

const parsed = (text: string): N | undefined => {
  try { return parseSource({ path: CHANGES_PATH, text }).program; } catch { return undefined; }
};

/** An absent file is an empty list; anything that is not a literal list is a problem. */
export const readChangeList = (text: string | undefined): ChangeList => {
  if (text === undefined) return { changes: [], problems: [] };
  const program = parsed(text);
  const list = program && listIn(program);
  if (list?.type !== 'ArrayExpression') return unreadable;
  const changes = list.elements.map(entryOf);
  return changes.every((c: Change | undefined) => c) ? { changes, problems: [] } : unreadable;
};
