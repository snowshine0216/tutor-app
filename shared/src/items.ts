// Pure: which item is which on a worksheet. Question numbers repeat: the steps of a word problem (算式 / 答) share one
// n, and two sections may both start at 1. So an item is its n plus its order among the items with that n; when the
// expected items name their step, a step is matched by its name instead.
export type Numbered = { n?: number; part?: string };

const numberOf = (it: Numbered, i: number) => it.n ?? i + 1;

/** Keys for a list of items: "3" for the first item numbered 3, "3.2" for the second, and so on. */
export const itemKeys = (items: readonly Numbered[]): string[] => {
  const ns = items.map(numberOf);
  return ns.map((n, i) => {
    const before = ns.slice(0, i).filter((m) => m === n).length;
    return before ? `${n}.${before + 1}` : String(n);
  });
};

/** Each expected item with the reading it is scored against (undefined when it was not read), keyed as itemKeys. */
export const pairItems = <E extends Numbered, R extends Numbered>(expected: readonly E[], readings: readonly R[]) => {
  const byPart = expected.some((e) => e.part);
  const keysOf = (xs: readonly Numbered[]) => (byPart ? xs.map((x, i) => `${numberOf(x, i)}|${x.part ?? ''}`) : itemKeys(xs));
  const got = new Map(keysOf(readings).map((k, i) => [k, readings[i]] as const));
  const keys = itemKeys(expected);
  return keysOf(expected).map((k, i) => ({ key: keys[i], expected: expected[i], reading: got.get(k) }));
};
