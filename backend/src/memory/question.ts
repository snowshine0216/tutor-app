// Is this the same printed question? The model words a question a little differently on each check
// ("几支" vs "多少支", an added "（先算…）"), so exact text is not enough. Same numbers in the same order
// AND ≥ 80 % alike wording (character pairs) → same question. Other numbers → always a different question.

// Bracketed word notes the model adds; maths brackets like (3+4) have no words and stay.
const WORD_NOTE = /[（(][^（）()]*[\p{Script=Han}A-Za-z][^（）()]*[）)]/gu;
const SIMILAR = 0.8;

export const clean = (q: string) => q.normalize('NFKC').replace(WORD_NOTE, '');

const keyOf = (q: string): string => q.toLowerCase().replace(/[\s\p{P}]/gu, '');

export const questionKey = (q: string): string => keyOf(clean(q));

export const questionDigits = (q: string): string => clean(q).replace(/\D+/g, '');

const numbersOf = (q: string): string => (q.match(/\d+(?:\.\d+)?/g) ?? []).join(',');

// One question prepared once, so that comparing it with many others stays cheap.
type Profile = { key: string; numbers: string; pairs: ReadonlyMap<string, number>; counts: readonly (readonly [string, number])[]; size: number };

export const profileOfText = (q: string): Profile => {
  const key = keyOf(q);
  const pairs = [...key].slice(1).map((c, i) => key[i] + c);
  const counts = [...Map.groupBy(pairs, (p) => p)].map(([p, xs]) => [p, xs.length] as const);
  return { key, numbers: numbersOf(q), size: pairs.length, counts, pairs: new Map(counts) };
};

export const profileOf = (q: string): Profile => profileOfText(clean(q));

// Dice coefficient on character pairs (multiset). Very different lengths can never reach SIMILAR.
const alike = (a: Profile, b: Profile): number => {
  const total = a.size + b.size, best = (2 * Math.min(a.size, b.size)) / total;
  if (!a.size || !b.size || best < SIMILAR) return 0;
  return (2 * a.counts.reduce((n, [p, count]) => n + Math.min(count, b.pairs.get(p) ?? 0), 0)) / total;
};

const sameProfile = (a: Profile, b: Profile): boolean =>
  a.key === b.key || (a.numbers === b.numbers && alike(a, b) >= SIMILAR);

export const sameQuestion = (a: string, b: string): boolean => sameProfile(profileOf(a), profileOf(b));

// Visual questions (T107 C): identity = source + item occurrence + figure hash, never the wording alone. `key` is
// "scope|n|part|hash"; a hash of '' is a known visual question saved without its figure. Two figures with one stem
// stay apart; the same occurrence with a missing figure is the same item (a later save may attach it); a text-only
// row never matches a visual one, so a missing figure cannot borrow a nearby question's image.
type ItemFigure = { key: string; missing: boolean };
type Item = { text: string; figure?: ItemFigure; profile?: Profile };

export const occurrenceOf = (key: string) => key.slice(0, key.lastIndexOf('|'));

export const sameItem = (a: Item, b: Item): boolean => {
  if (!a.figure && !b.figure) return sameProfile(a.profile ?? profileOf(a.text), b.profile ?? profileOf(b.text));
  if (!a.figure || !b.figure) return false;
  return a.figure.key === b.figure.key
    || (occurrenceOf(a.figure.key) === occurrenceOf(b.figure.key) && (a.figure.missing || b.figure.missing));
};
