// The `run` of a guarded check is its callback: it must be readable here, and able to report something.
import { isFunction, kids, type N } from './ast';
import type { Resolve } from './scope';

const unwrapped = (n: N): N => (/^TS(As|Satisfies|NonNull)Expression$/.test(n.type) ? unwrapped(n.expression) : n);
const empty = (n: N | null | undefined) => !n || (unwrapped(n).type === 'ArrayExpression' && unwrapped(n).elements.length === 0);

// The returns of the function itself, not of a callback inside it.
const returns = (node: N): N[] => kids(node).filter((k) => !isFunction(k))
  .flatMap((k) => (k.type === 'ReturnStatement' || k.type === 'ThrowStatement' ? [k] : returns(k)));

const silent = (run: N): boolean => {
  if (run.body.type !== 'BlockStatement') return empty(run.body);
  return returns(run.body).every((r) => r.type === 'ReturnStatement' && empty(r.argument));
};

export const runOf = (object: N, run: N, resolve: Resolve): N | undefined => {
  if (run.type === 'ObjectMethod') return run;
  const { value } = run;
  if (isFunction(value)) return value;
  return value.type === 'Identifier' ? resolve(value.name, object) : undefined;
};

export const runFaults = (run: N | undefined): string[] => {
  if (!run) return ['the run of this check cannot be read'];
  return silent(run) ? ['the run of this check can report nothing'] : [];
};
