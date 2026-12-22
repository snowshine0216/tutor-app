// Guard metadata no reader recognized. It must never disappear silently. Recognized as metadata: a `guards` list holding
// a key-like string, `guards` inside `meta` or on a check-like object (`id: 'C<n>'`), and a `type: 'guard'` annotation.
// A `guards` property holding anything else is ordinary data (test rows carry `{ guards: keys }`).
import { descend, literal, prop, type N, type Source } from './ast';
import { isGuardEntry, literals, strings } from './declarations';
import type { Problem } from './types';

const keyLike = (value: N) => strings(value)?.some((s) => /^R\d+/.test(s)) ?? false;

const suspects = (node: N): N[] => {
  if (node.type !== 'ObjectExpression') return [];
  const [guards, meta] = [prop(node, 'guards'), prop(node, 'meta')];
  const check = /^C\d+$/.test(literal(prop(node, 'id')?.value) ?? '');
  const inMeta = meta?.value?.type === 'ObjectExpression' ? prop(meta.value, 'guards') : undefined;
  const annotation = isGuardEntry(node) && prop(node, 'description') ? [node] : [];
  return [...(guards && (check || keyLike(guards.value)) ? [guards] : []), ...(inMeta ? [inMeta] : []), ...annotation];
};

// The literal keys a misplaced `guards` property or annotation entry holds; null when none can be read.
const keysIn = (node: N): (string | null)[] => {
  const value: N | undefined = node.type === 'ObjectExpression' ? prop(node, 'description')?.value : node.value;
  const keys = [...new Set(literals(value))];
  return keys.length ? keys : [null];
};

export const strayGuards = (source: Source, consumed: readonly N[]): Problem[] => {
  const known = new Set(consumed);
  return [...new Set(descend(source.program).flatMap(suspects))].filter((n) => !known.has(n)).flatMap((n) => keysIn(n).map((key) => (
    { key, path: source.path, line: n.loc.start.line, message: 'guard metadata on something that is not a recognized test or check' }
  )));
};
