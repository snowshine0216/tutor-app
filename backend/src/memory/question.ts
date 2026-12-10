// Is this the same printed question? The model words a question a little differently on each check
// ("几支" vs "多少支", an added "（先算…）"), so exact text is not enough. Same numbers in the same order
// AND ≥ 80 % alike wording (character pairs) → same question. Other numbers → always a different question.

// Bracketed word notes the model adds; maths brackets like (3+4) have no words and stay.
const WORD_NOTE = /[（(][^（）()]*[\p{Script=Han}A-Za-z][^（）()]*[）)]/gu;
const SIMILAR = 0.8;

const clean = (q: string) => q.normalize('NFKC').replace(WORD_NOTE, '');

export const questionKey = (q: string): string => clean(q).toLowerCase().replace(/[\s\p{P}]/gu, '');

const numbersOf = (q: string): string => (clean(q).match(/\d+(?:\.\d+)?/g) ?? []).join(',');

const pairs = (s: string): string[] => [...s].slice(1).map((c, i) => s[i] + c);

// Dice coefficient on character pairs (multiset).
const alike = (a: string, b: string): number => {
  const pa = pairs(a), pb = pairs(b);
  if (!pa.length || !pb.length) return a === b ? 1 : 0;
  const count = (xs: readonly string[], p: string) => xs.filter((x) => x === p).length;
  const common = [...new Set(pa)].reduce((n, p) => n + Math.min(count(pa, p), count(pb, p)), 0);
  return (2 * common) / (pa.length + pb.length);
};

export const sameQuestion = (a: string, b: string): boolean => {
  const ka = questionKey(a), kb = questionKey(b);
  if (ka === kb) return true;
  return numbersOf(a) === numbersOf(b) && alike(ka, kb) >= SIMILAR;
};
