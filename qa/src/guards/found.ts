// What one reader of a file found, and the shared step from declared keys to guards.
import type { N } from './ast';
import type { Guard, Problem } from './types';

export type Found = { guards: Guard[]; problems: Problem[]; consumed: N[] };

const KEY = /^R[1-9]\d*\.[1-9]\d*$/;

export const found = (over: Partial<Found> = {}): Found => ({ guards: [], problems: [], consumed: [], ...over });
export const merge = (parts: readonly Found[]): Found => found({
  guards: parts.flatMap((p) => p.guards), problems: parts.flatMap((p) => p.problems), consumed: parts.flatMap((p) => p.consumed),
});

/**
 * Guards for the well-formed keys. `faults` concern the declaration; `perKey` concern the test behind it and are
 * reported under each key.
 */
export const declare = (
  keys: readonly string[], guard: Omit<Guard, 'key' | 'correction'>, faults: readonly string[], perKey: readonly string[] = [],
): Found => {
  const at = (key: string | null, message: string): Problem => ({ key, path: guard.file, line: guard.line, message });
  const good = keys.filter((k) => KEY.test(k));
  return found({
    guards: good.map((key) => ({ ...guard, key, correction: key.split('.')[0] })),
    problems: [
      ...keys.filter((k) => !KEY.test(k)).map((k) => at(k, 'malformed key, use R<n>.<k>')),
      ...faults.map((m) => at(keys[0] ?? null, m)),
      ...good.flatMap((k) => perKey.map((m) => at(k, m))),
    ],
  });
};
