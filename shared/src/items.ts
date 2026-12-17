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

type Pick = { used: Set<number>; at: (number | undefined)[] };
const choose = (acc: Pick, at: number | undefined): Pick =>
  ({ used: at === undefined ? acc.used : new Set([...acc.used, at]), at: [...acc.at, at] });
// The first reading index that `ok` accepts and no earlier pass has taken.
const firstFree = (n: number, taken: Set<number>, ok: (j: number) => boolean) =>
  Array.from({ length: n }, (_, k) => k).find((k) => !taken.has(k) && ok(k));
const defined = (xs: readonly (number | undefined)[]) => xs.filter((x): x is number => x !== undefined);

/**
 * Each expected item with the reading it is scored against (undefined when it was not read), keyed as itemKeys.
 * First by question text (and step), because two readers number one sheet differently (a label copies one model's
 * numbers, T52); then, for a question read differently, by number and step or order. A reading is used once.
 * With `sameAnswer` (scoring against a label), blanks that share a number pair by matching answer before order, and a
 * blank left over takes the reading left over for its number: a reader may list them in another order (R63).
 */
export const pairItems = <E extends Numbered, R extends Numbered>(expected: readonly E[], readings: readonly R[], sameAnswer?: (e: E, r: R) => boolean) => {
  const byPart = expected.some((e) => e.part);
  // With named steps, a number and step plus its order: two unnamed blanks numbered 2 stay two keys (T57 X3-8).
  const groupOf = (xs: readonly Numbered[]) => xs.map((x, i) => (byPart ? `${numberOf(x, i)}|${x.part ?? ''}` : String(numberOf(x, i))));
  const numberKeys = (xs: readonly Numbered[]): string[] => (byPart ? withOrdinal(groupOf(xs)) as string[] : itemKeys(xs));
  const textKeys = (xs: readonly Numbered[]) => withOrdinal(xs.map((x) => (textOf(x.question) ? `${textOf(x.question)}|${byPart ? x.part ?? '' : ''}` : undefined)));
  const index = (keys: readonly (string | undefined)[]) => new Map(keys.flatMap((k, i) => (k === undefined ? [] : [[k, i] as const])));
  const [byText, byNumber] = [index(textKeys(readings)), index(numberKeys(readings))];
  const [eText, eNumber, eGroup, rGroup] = [textKeys(expected), numberKeys(expected), groupOf(expected), groupOf(readings)];
  const firstPass = eText.map((k) => (k === undefined ? undefined : byText.get(k)));
  const sameGroup = (i: number) => (j: number) => eGroup[i] === rGroup[j];
  const answered = expected.reduce<Pick>((acc, e, i) => {
    if (firstPass[i] !== undefined || !sameAnswer) return choose(acc, undefined);
    const taken = new Set([...acc.used, ...defined(firstPass)]);
    return choose(acc, firstFree(readings.length, taken, (j) => sameGroup(i)(j) && readings[j] !== undefined && sameAnswer(e, readings[j])));
  }, { used: new Set(), at: [] });
  const reserved = new Set(defined([...firstPass, ...answered.at]));
  const picked = expected.reduce<Pick>((acc, _, i) => {
    const early = firstPass[i] ?? answered.at[i];
    if (early !== undefined) return choose(acc, early);
    const taken = new Set([...acc.used, ...reserved]);
    const number = eNumber[i];
    const fallback = number === undefined ? undefined : byNumber.get(number);
    const exact = fallback !== undefined && !taken.has(fallback) ? fallback : undefined;
    return choose(acc, exact ?? (sameAnswer ? firstFree(readings.length, taken, sameGroup(i)) : undefined));
  }, { used: new Set(), at: [] });
  const keys = itemKeys(expected);
  return expected.map((e, i) => ({ key: keys[i], expected: e, at: picked.at[i] ?? null, reading: picked.at[i] === undefined ? undefined : readings[picked.at[i] as number] }));
};
