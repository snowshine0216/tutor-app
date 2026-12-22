// Numbers keys (spec D2): a declaration keeps the key it has for a correction; a new one takes the next free number.

/** A declaration (`site`) that a correction wants a key on, with the keys it already carries. */
export type Claim = { site: string; correction: string; existing: readonly string[] };

const numberOf = (correction: string, keys: readonly string[]) =>
  Math.max(0, ...keys.filter((k) => k.startsWith(`${correction}.`)).map((k) => Number(k.slice(correction.length + 1))));

type Numbered = ReadonlyMap<string, readonly string[]>;

const claim = (taken: readonly string[]) => (added: Numbered, { site, correction, existing }: Claim): Numbered => {
  const own = added.get(site) ?? [];
  if ([...existing, ...own].some((k) => k.startsWith(`${correction}.`))) return added;
  const next = numberOf(correction, [...taken, ...[...added.values()].flat()]) + 1;
  return new Map([...added, [site, [...own, `${correction}.${next}`]]]);
};

/** The new keys of each site. `taken` is every key declared anywhere and every key the change list retired. */
export const newKeys = (claims: readonly Claim[], taken: readonly string[]): Numbered =>
  claims.reduce(claim(taken), new Map());
