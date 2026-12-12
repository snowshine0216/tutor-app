// Pure: which item is which on a worksheet. Question numbers repeat: the steps of a word problem (算式 / 答) share one
// n, and two sections may both start at 1. So an item is its n plus its order among the items with that n; when the
// expected items name their step, a step is matched by its name instead.
export type Numbered = { n?: number; part?: string; question?: string };

const numberOf = (it: Numbered, i: number) => it.n ?? i + 1;

/** Keys for a list of items: "3" for the first item numbered 3, "3.2" for the second, and so on. */
export const itemKeys = (items: readonly Numbered[]): string[] => {
  const ns = items.map(numberOf);
  return ns.map((n, i) => {
    const before = ns.slice(0, i).filter((m) => m === n).length;
    return before ? `${n}.${before + 1}` : String(n);
  });
};

// Question text as a key: case, spaces and punctuation ignored.
const textOf = (q: unknown) => String(q ?? '').toLowerCase().replace(/[\s.!?。！？,，、:：;；()（）_]/g, '');
const withOrdinal = (keys: readonly (string | undefined)[]) =>
  keys.map((k, i) => (k === undefined ? undefined : `${k}#${keys.slice(0, i).filter((x) => x === k).length}`));

/**
 * Each expected item with the reading it is scored against (undefined when it was not read), keyed as itemKeys.
 * First by question text (and step), because two readers number one sheet differently (a label copies one model's
 * numbers, T52); then, for a question read differently, by number and step or order. A reading is used once.
 */
export const pairItems = <E extends Numbered, R extends Numbered>(expected: readonly E[], readings: readonly R[]) => {
  const byPart = expected.some((e) => e.part);
  // With named steps, a number and step plus its order: two unnamed blanks numbered 2 stay two keys (T57 X3-8).
  const numberKeys = (xs: readonly Numbered[]): string[] => (byPart ? withOrdinal(xs.map((x, i) => `${numberOf(x, i)}|${x.part ?? ''}`)) as string[] : itemKeys(xs));
  const textKeys = (xs: readonly Numbered[]) => withOrdinal(xs.map((x) => (textOf(x.question) ? `${textOf(x.question)}|${byPart ? x.part ?? '' : ''}` : undefined)));
  const index = (keys: readonly (string | undefined)[]) => new Map(keys.flatMap((k, i) => (k === undefined ? [] : [[k, i] as const])));
  const [byText, byNumber] = [index(textKeys(readings)), index(numberKeys(readings))];
  const [eText, eNumber] = [textKeys(expected), numberKeys(expected)];
  const firstPass = eText.map((k) => (k === undefined ? undefined : byText.get(k)));
  const picked = expected.reduce<{ used: Set<number>; at: (number | undefined)[] }>((acc, _, i) => {
    const fallback = byNumber.get(eNumber[i]);
    const at = firstPass[i] ?? (fallback !== undefined && !acc.used.has(fallback) && !firstPass.includes(fallback) ? fallback : undefined);
    return { used: at === undefined ? acc.used : new Set([...acc.used, at]), at: [...acc.at, at] };
  }, { used: new Set(), at: [] });
  const keys = itemKeys(expected);
  return expected.map((e, i) => ({ key: keys[i], expected: e, at: picked.at[i] ?? null, reading: picked.at[i] === undefined ? undefined : readings[picked.at[i] as number] }));
};
