// Pure: whether a question already lists its printed choices, in order (F08). A walk over the positions a list can
// have reached, so no question or choice makes it backtrack, as one regular expression over the choices did.

/** Characters of a question looked at. A list past them is not found, and the choices are then added again. */
const SCAN = 1_000;
const WORD_EDGE = /[\p{Script=Latin}\p{N}]/u;
// Between two printed choices there is only punctuation, "or" or a choice letter ("A." "B)").
const SEPARATOR = /[^\p{L}\p{N}]|or(?![a-z0-9_])|还是|[a-h][.)、]/uy;

const plain = (s: string) => s.normalize('NFKC').toLowerCase();

// Every position one or more separators past one of `from`.
const pastSeparators = (text: string, from: readonly number[]): number[] => {
  const ended = new Set(from);
  const reached = new Set<number>();
  for (let i = 0; i < text.length; i += 1) {
    if (!ended.has(i) && !reached.has(i)) continue;
    SEPARATOR.lastIndex = i;
    const found = SEPARATOR.exec(text);
    if (found) reached.add(i + found[0].length);
  }
  return [...reached];
};

const endsOf = (text: string, choice: string, starts: readonly number[]) =>
  starts.filter((i) => text.startsWith(choice, i)).map((i) => i + choice.length);

export const listsChoices = (question: string, choices: readonly string[]): boolean => {
  const text = plain(question.slice(0, SCAN));
  const [first = '', ...rest] = choices.map(plain);
  const starts = Array.from({ length: text.length + 1 }, (_, i) => i).filter((i) => !WORD_EDGE.test(text.charAt(i - 1)));
  const ends = rest.reduce((at, choice) => endsOf(text, choice, pastSeparators(text, at)), endsOf(text, first, starts));
  return ends.some((i) => !WORD_EDGE.test(text.charAt(i)));
};
